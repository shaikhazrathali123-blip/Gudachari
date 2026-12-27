import { type Building, type DistrictId, LANDMARKS, XS, ZS, heightAt } from './city';
import type { DrawnBox } from './cityMeshes';

/** How the shader paints a box. Boxes with no style stay plain. */
export const STYLE = { plain: 0, harbour: 1, oldTown: 2, docklands: 3, civic: 4, heights: 5, container: 6, dirty: 7 } as const;

const DISTRICT_STYLE: Record<DistrictId, number> = {
  harbour: STYLE.harbour, 'old-town': STYLE.oldTown, docklands: STYLE.docklands, civic: STYLE.civic, heights: STYLE.heights, tunnels: STYLE.plain,
};
export const buildingStyle = (id: DistrictId): number => DISTRICT_STYLE[id];

/** Styles of all landmark parts, in the order they are drawn. */
export function landmarkStyles(): number[] {
  return LANDMARKS.flatMap((l) => l.parts.map((p) => {
    if (l.id === 'gantry' || Math.min(p.w, p.d) < 4) return STYLE.dirty;
    if (l.id === 'police-hq') return STYLE.civic;
    return l.id === 'clock-tower' ? STYLE.oldTown : STYLE.dirty;
  }));
}

/** A steady random number from a place. */
function chance(b: Building, n: number): number {
  const v = Math.sin(b.x * 12.9898 + b.z * 78.233 + n * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

/** Windows of one style. Used by the shader and by the parts that hang under windows, so the two always line up. */
interface Windows {
  /** Width of a bay and height of a floor. */
  bay: number;
  storey: number;
  /** Share of the bay that is glass, and the bottom and top of the glass above the floor. */
  part: number;
  low: number;
  high: number;
  /** Share of windows with a light on. */
  lit: number;
  /** Height of the ground floor. */
  first: number;
}
const SHED: Windows = { bay: 6, storey: 3.6, part: 0.5, low: 1.9, high: 2.9, lit: 0.16, first: 4.4 };
const HOUSE: Windows = { bay: 2.5, storey: 3, part: 0.4, low: 0.9, high: 2.3, lit: 0.3, first: 3.2 };
const OFFICE: Windows = { bay: 1.7, storey: 3.3, part: 0.9, low: 0.35, high: 3.05, lit: 0.26, first: 3.6 };
const VILLA: Windows = { bay: 3.2, storey: 2.9, part: 0.5, low: 0.8, high: 2.2, lit: 0.34, first: 2.9 };
const glsl = (w: Windows) => Object.entries(w).map(([k, v]) => `${k} = ${v.toFixed(3)};`).join(' ');

/** Most floors that get ledges, and most windows of one building with something hanging under them. */
const LEDGES = 7;
const HANGING = 6;
const WASHING = ['#b8b2a2', '#8c3f35', '#3f6c86', '#b98a3a', '#6d7f5a'];
const RAILS = ['#a79f8c', '#7f9a94', '#a88468', '#8893a0'];

const AWNINGS = ['#6b2f2a', '#2d4a3d', '#2f3f5c', '#7a6534'];

/** Small parts added to one building when it is close. Only for looks: nothing here is solid. */
export function buildingDetail(b: Building): DrawnBox[] {
  const out: DrawnBox[] = [];
  const top = b.y + b.h;
  const add = (x: number, y: number, z: number, w: number, h: number, d: number, colour: string, style: number = STYLE.dirty) =>
    out.push({ at: [b.x + x, y + h / 2, b.z + z], size: [w, h, d], colour, style });
  const old = b.district === 'old-town';
  const villa = b.district === 'heights';

  // Roof edge.
  const lip = villa ? 0.6 : 0.25;
  add(0, top - 0.1, 0, b.w + lip * 2, 0.4, b.d + lip * 2, villa ? '#5a4238' : '#555a5c');
  if (villa) add(0, top + 0.3, 0, b.w * 0.72, 0.9, b.d * 0.72, '#4d3930');

  // On the roof.
  const rx = (chance(b, 1) - 0.5) * b.w * 0.45;
  const rz = (chance(b, 2) - 0.5) * b.d * 0.45;
  if (old || villa) {
    const side = chance(b, 3) < 0.5 ? -1 : 1;
    add(side * b.w * 0.36, top + 0.2, rz, 0.9, 2.1, 1.3, '#6b4a3c');
    add(side * b.w * 0.36, top + 2.3, rz, 1.1, 0.2, 1.5, '#3f3a37');
  } else {
    add(rx, top + 0.3, rz, 3.2, 1.6, 2.4, '#7b8183');
    add(-rx, top + 0.3, -rz + 2.5, 1.6, 1.1, 1.6, '#62686b');
    if (b.district === 'civic') add(-b.w * 0.3, top + 0.3, 0, 0.16, 5, 0.16, '#3a4045');
  }
  // Black water tanks on the roof. Two crossed boxes and a lid look round from the street.
  if (old || villa || b.district === 'civic') {
    const tanks = 1 + Math.floor(chance(b, 6) * 1.5);
    for (let i = 0; i < tanks; i++) {
      const [x, z] = [rx * 0.6 + i * 1.7 - 0.8, -rz - 0.6];
      const y = top + (villa ? 1.2 : 0.3);
      add(x, y, z, 1.2, 1.5, 0.8, '#1b1e20');
      add(x, y, z, 0.8, 1.49, 1.2, '#1b1e20');
      add(x, y + 1.45, z, 0.6, 0.2, 0.6, '#24282a');
    }
  } else {
    for (const s of [-0.32, 0, 0.32]) add(b.w > b.d ? s * b.w : 0, top + 0.3, b.w > b.d ? 0 : s * b.d, 1.1, 0.7, 1.1, '#868c8d');
  }

  // The front is the side nearest to a road.
  const near = (lines: readonly number[], v: number) => Math.min(...lines.map((l) => Math.abs(l - v)));
  const fronts = [
    { x: 1, z: 0, far: near(XS, b.x + b.w / 2) }, { x: -1, z: 0, far: near(XS, b.x - b.w / 2) },
    { x: 0, z: 1, far: near(ZS, b.z + b.d / 2) }, { x: 0, z: -1, far: near(ZS, b.z - b.d / 2) },
  ];
  const f = fronts.reduce((a, c) => (c.far < a.far ? c : a));
  const [ex, ez] = [(f.x * b.w) / 2, (f.z * b.d) / 2];
  const wide = f.x ? b.d : b.w;
  /** A part on the front wall, `deep` metres out and `across` metres along. */
  const front = (y: number, across: number, h: number, deep: number, colour: string) =>
    add(ex + (f.x * deep) / 2, y, ez + (f.z * deep) / 2, f.x ? deep : across, h, f.x ? across : deep, colour);
  const ground = heightAt(b.x + ex, b.z + ez);
  front(ground - 0.3, 2, 0.45, 0.7, '#85888a');
  if (old && chance(b, 4) < 0.7) front(2.85, wide * 0.7, 0.16, 1, AWNINGS[Math.floor(chance(b, 5) * AWNINGS.length)]!);
  else if (!old) front(ground + 2.75, 2.8, 0.18, 1, '#4a5054');

  /** A part anywhere on the front: `out` metres from the wall to its middle, `side` metres along from the centre. */
  const hang = (side: number, y: number, out: number, across: number, h: number, deep: number, colour: string) =>
    add(ex + f.x * out + f.z * side, y, ez + f.z * out + f.x * side, f.x ? deep : across, h, f.x ? across : deep, colour);
  const foot = heightAt(b.x, b.z);
  const w = old ? HOUSE : villa ? VILLA : b.district === 'civic' ? OFFICE : SHED;
  if (w === SHED) {
    // Steel columns between the roller doors.
    const doors = Math.max(1, Math.floor(wide / 7));
    for (let i = 0; i <= doors; i++) hang((i / doors - 0.5) * (wide - 0.3), b.y, 0.1, 0.28, b.h - 0.1, 0.2, '#4c5457');
    front(foot + w.first - 0.35, wide, 0.22, 0.26, '#565e61');
  } else {
    const floors = Math.max(0, Math.floor((top - foot - w.first - w.high - 0.2) / w.storey) + 1);
    // A shade over the windows of every floor, or a thin ledge on offices.
    const reach = w === OFFICE ? 0.16 : 0.36;
    for (let row = 0; row < Math.min(floors, LEDGES); row++) {
      const y = foot + w.first + row * w.storey + (w === OFFICE ? -0.14 : w.high + 0.16);
      add(0, y, 0, b.w + reach * 2, w === OFFICE ? 0.2 : 0.1, b.d + reach * 2, w === OFFICE ? '#6d7478' : '#8b867a');
    }
    const columns = Math.max(1, Math.floor(wide / w.bay));
    const bay = wide / columns;
    const rail = RAILS[Math.floor(chance(b, 7) * RAILS.length)]!;
    let left = HANGING;
    for (let row = 0; row < floors && w !== OFFICE; row++) {
      for (let i = 0; i < columns && left > 0; i++) {
        const luck = chance(b, 20 + row * 31 + i);
        const side = ((i + 0.5) / columns - 0.5) * wide;
        const y = foot + w.first + row * w.storey;
        if (luck < 0.24) {
          // A balcony, with washing over the wall of some. It is solid inside, which cannot be seen from the street.
          const across = bay * 0.86;
          hang(side, y - 0.14, 0.5, across, 0.92, 1, rail);
          hang(side, y + 0.76, 0.52, across + 0.1, 0.07, 1.08, '#9b968a');
          if (luck < 0.1) for (const s of [-0.3, 0.25]) hang(side + s * across, y + 0.2 + s * 0.3, 1.02, 0.5, 0.66, 0.03, WASHING[Math.floor((luck * 97 + s * 4 + 9) % WASHING.length)]!);
          left--;
        } else if (luck > 0.8) {
          // The outside half of an air conditioner.
          hang(side, y + 0.12, 0.24, 0.86, 0.58, 0.34, '#b9bab4');
          hang(side - 0.12, y + 0.2, 0.42, 0.42, 0.42, 0.02, '#2a2f32');
          left--;
        }
      }
    }
  }

  // Drainpipe near one end of the front.
  const end = wide / 2 - 0.35;
  add(ex + f.x * 0.08 + f.z * end, b.y, ez + f.z * 0.08 + f.x * end, 0.16, b.h - 0.1, 0.16, '#363c40', STYLE.plain);
  return out;
}

export const FACADE_VERTEX_HEAD = /* glsl */ `
  attribute float aStyle;
  varying vec3 vLocal;
  flat varying vec3 vFace;
  flat varying vec3 vBoxSize;
  flat varying vec4 vBox;
`;
export const FACADE_VERTEX = /* glsl */ `
  vFace = normal;
  vBoxSize = vec3(1.0);
  vBox = vec4(0.0);
  #ifdef USE_INSTANCING
    vBoxSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vBox = vec4(instanceMatrix[3].x, instanceMatrix[3].y + vBoxSize.y * 0.5, instanceMatrix[3].z, aStyle);
  #endif
  vLocal = position * vBoxSize;
`;

/** Needs vCity, hillAt, HASH and NOISE. Every derivative and texture read happens before the first branch. */
export const FACADE_FRAGMENT = /* glsl */ `
  varying vec3 vLocal;
  flat varying vec3 vFace;
  flat varying vec3 vBoxSize;
  flat varying vec4 vBox;
  float band(float v, float low, float high, float px) {
    return clamp((v - low) / px + 0.5, 0.0, 1.0) * clamp((high - v) / px + 0.5, 0.0, 1.0);
  }
  vec3 facade(vec3 base, out vec3 glow) {
    glow = vec3(0.0);
    vec3 step3 = max(fwidth(vLocal), vec3(0.001));
    bool roof = abs(vFace.y) > 0.5;
    bool sideX = abs(vFace.x) > 0.5;
    float u = sideX ? vLocal.z : vLocal.x;
    float wide = sideX ? vBoxSize.z : vBoxSize.x;
    float pu = sideX ? step3.z : step3.x;
    float pv = step3.y;
    float foot = hillAt(vBox.xz);
    float up = vCity.y - foot;
    float above = vCity.y - hillAt(vCity.xz);
    float top = vBox.y - foot;
    float dirt = fbm(roof ? vCity.xz * 0.7 : vec2(u + vBox.x, up + vBox.z) * 0.7);
    float streak = fbm(vec2((u + vBox.x) * 3.0, up * 0.15 + vBox.z));
    float style = floor(vBox.w + 0.5);
    // Where plaster has fallen off.
    float worn = smoothstep(0.6, 0.63, fbm(vec2(u + vBox.z, up + vBox.x) * 0.35) + 0.05 * dirt);
    if (style < 0.5) return base;
    vec3 wall = base * (0.7 + 0.6 * dirt);
    if (roof) return wall * (style > 5.5 ? 1.0 : 0.75);
    wall *= 0.78 + 0.44 * streak;
    if (style > 6.5) return wall;

    // Ridged metal on containers and sheds.
    bool metal = style < 1.5 || (style > 2.5 && style < 3.5) || style > 5.5;
    if (metal) {
      float ridge = style > 5.5 ? 0.3 : 0.45;
      float keep = 1.0 - smoothstep(0.2, 0.5, pu / ridge);
      wall *= 1.0 + 0.22 * keep * sin(u / ridge * 6.2832);
    }
    if (style > 5.5) {
      // Joints between stacked containers, and the bars of the doors on the short ends.
      float joint = abs(fract(vCity.y / 2.59 + 0.5) - 0.5) * 2.59;
      wall *= 1.0 - 0.5 * band(joint, -1.0, 0.09, pv);
      if (wide < 3.0) wall *= 1.0 - 0.5 * band(abs(u), -1.0, 0.04, pu) - 0.3 * band(abs(abs(u) - 0.55), -1.0, 0.04, pu);
      return wall;
    }

    // Shape of the windows: width of a bay, height of a floor, share of the bay that is glass, bottom and top of the glass.
    float bay; float storey; float part; float low; float high; float lit; float first;
    ${glsl(SHED)}
    if (style > 1.5 && style < 2.5) { ${glsl(HOUSE)} }
    if (style > 3.5 && style < 4.5) { ${glsl(OFFICE)} }
    if (style > 4.5) { ${glsl(VILLA)} }

    // Brick courses.
    if (style > 1.5 && style < 2.5) {
      float course = up / 0.24;
      float keep = 1.0 - smoothstep(0.15, 0.5, pv / 0.24);
      float shift = mod(floor(course), 2.0) * 0.5;
      float gaps = max(1.0 - band(fract(course), 0.12, 2.0, pv / 0.24), 1.0 - band(fract(u / 0.6 + shift), 0.05, 2.0, pu / 0.6));
      wall = mix(wall * vec3(1.08, 0.94, 0.86), wall * 1.3, gaps * keep * 0.6);
      // Most houses are plastered and painted in soft colours. Bricks show where the plaster is gone.
      float which = hash21(floor(vBox.xz) + 3.0);
      if (which > 0.3) {
        vec3 paint = which < 0.47 ? vec3(1.15, 0.95, 0.62) : which < 0.64 ? vec3(0.72, 1.02, 0.92) : which < 0.82 ? vec3(1.1, 0.8, 0.7) : vec3(0.78, 0.93, 1.1);
        vec3 plaster = paint * (dot(base, vec3(0.33)) * 1.5 + 0.03) * (0.72 + 0.5 * dirt) * (0.72 + 0.5 * streak);
        wall = mix(plaster, wall * 0.8, worn);
      }
    }

    float face = vFace.x * 1.0 + vFace.z * 2.0;
    vec2 seed = floor(vBox.xz) + vec2(face * 17.0, face * 5.0);
    bool ground = up < first;
    if (ground) {
      wall *= 0.72;
      bay = metal ? 7.0 : (style > 4.5 ? 3.2 : 4.2);
      low = metal ? 0.0 : (style > 4.5 ? 0.9 : 0.5);
      high = metal ? 3.7 : (style > 4.5 ? 2.2 : 2.7);
      part = metal ? 0.62 : (style > 4.5 ? 0.5 : 0.84);
      lit = metal ? 0.0 : 0.38;
    }
    float count = max(1.0, floor(wide / bay));
    bay = wide / count;
    float along = (u / wide + 0.5) * count;
    float column = clamp(floor(along), 0.0, count - 1.0);
    float row = ground ? -1.0 : floor((up - first) / storey);
    float x = abs(along - column - 0.5) * bay;
    float y = ground ? up : up - first - row * storey;
    float halfGlass = bay * part * 0.5;
    float fits = ground ? step(first, top + 0.1) : step(first + row * storey + high + 0.2, top);
    // Far away the pattern melts into its average, so it does not shimmer.
    float sharp = 1.0 - smoothstep(0.25, 0.7, max(pu / bay, pv / storey));
    float share = part * (high - low) / (ground ? first : storey);
    float glass = mix(share, band(x, -1.0, halfGlass, pu) * band(y, low, high, pv), sharp) * fits;
    float frame = mix(share, band(x, -1.0, halfGlass + 0.12, pu) * band(y, low - 0.12, high + 0.12, pv), sharp) * fits;
    float pane = band(x, -1.0, 0.04, pu) + band(abs(y - mix(low, high, 0.6)), -1.0, 0.035, pv);
    float bars = (style > 3.5 && style < 4.5 ? 0.0 : min(1.0, pane)) * sharp;

    // Rain has washed soot down from the ends of every sill.
    float below = low - y;
    if (!ground) wall *= 1.0 - 0.38 * sharp * step(0.0, below) * exp(-below * 1.6) * band(x, halfGlass * 0.55, halfGlass + 0.1, 0.12) * smoothstep(0.3, 0.6, streak);
    bool shop = ground && style > 1.5 && style < 2.5 && hash21(seed + column * 5.0 + 2.0) < 0.45;
    if ((ground && metal) || shop) {
      // Roller doors.
      float slat = 1.0 - 0.3 * band(fract(y / 0.3), 0.0, 0.2, pv / 0.3) * (1.0 - smoothstep(0.2, 0.6, pv / 0.3));
      vec3 shutter = mix(vec3(0.16, 0.2, 0.23), vec3(0.3, 0.2, 0.12), step(0.6, hash21(seed + column)));
      if (shop) shutter = mix(vec3(0.1, 0.17, 0.24), vec3(0.12, 0.2, 0.15), step(0.5, hash21(seed + column * 3.0)));
      shutter *= slat * (0.7 + 0.6 * dirt);
      wall = mix(mix(wall, wall * 0.45, frame), shutter, glass);
    } else {
      vec2 id = vec2(column, row + 2.0) * vec2(3.0, 7.0) + seed;
      float on = step(1.0 - lit, hash21(id));
      float tone = hash21(id + 41.0);
      vec3 light = mix(vec3(1.0, 0.56, 0.22), vec3(0.55, 0.75, 1.0), step(style > 3.5 && style < 4.5 ? 0.45 : 0.84, tone));
      light *= 0.35 + 0.5 * hash21(id + 83.0);
      // Dark glass mirrors a little of the sky, more towards the top.
      vec3 pale = mix(vec3(0.03, 0.042, 0.055), vec3(0.1, 0.135, 0.175), smoothstep(low, high, y + (streak - 0.5) * 1.6));
      vec3 trim = style > 3.5 && style < 4.5 ? wall * 0.5 : wall * 1.35;
      wall = mix(mix(wall, trim, frame), pale, glass * (1.0 - bars));
      // Behind a lit window: a bright ceiling, curtains drawn to the sides or a blind part way down, and dark furniture.
      float side = (along - column - 0.5) * bay;
      float rise = clamp((y - low) / (high - low), 0.0, 1.0);
      float kind = hash21(id + 19.0);
      float folds = 0.75 + 0.25 * sin(side * 42.0) * (1.0 - smoothstep(0.02, 0.08, pu));
      vec3 cloth = mix(vec3(0.75, 0.42, 0.3), vec3(0.6, 0.62, 0.45), hash21(id + 61.0));
      vec3 room = light * (0.55 + 0.75 * rise);
      float shelf = low + (high - low) * (0.12 + 0.34 * hash21(id + floor(side / 0.42) + 7.0));
      room *= 1.0 - 0.6 * band(y, -1.0, shelf, pv);
      if (kind < 0.45) room = mix(room, light * cloth * folds, band(x, halfGlass * (0.35 + kind), 99.0, pu));
      else if (kind < 0.7) room = mix(room, light * 0.62 * (0.85 + 0.15 * sin(y * 60.0) * (1.0 - smoothstep(0.02, 0.05, pv))), band(rise, 1.3 - kind, 9.0, pv));
      light = mix(light, room, sharp);
      glow = mix(vec3(0.75, 0.55, 0.38) * 0.6 * lit, light * on, sharp) * glass * (1.0 - bars);
    }
    // A door in the middle of each side. It follows the slope of the ground.
    float close = 1.0 - smoothstep(0.3, 0.9, pu);
    float around = band(abs(u), -1.0, 0.75, pu) * band(above, -1.0, 2.5, pv) * close;
    float door = band(abs(u), -1.0, 0.6, pu) * band(above, -1.0, 2.35, pv) * close;
    vec3 paint = mix(vec3(0.16, 0.07, 0.05), vec3(0.05, 0.11, 0.13), step(0.5, hash21(seed + 9.0)));
    wall = mix(mix(wall, base * 1.2, around), paint, door);
    glow *= 1.0 - around;
    // Splashed dirt along the bottom.
    return wall * (0.65 + 0.35 * smoothstep(0.0, 1.2, above + dirt * 0.6));
  }
`;
