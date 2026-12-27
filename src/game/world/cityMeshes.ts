import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DataTexture, Euler, InstancedBufferAttribute, InstancedMesh, LinearFilter, Matrix4, MeshBasicMaterial,
  MeshStandardMaterial, Quaternion, RGFormat, Vector3,
} from 'three';
import {
  BUILDINGS, CHAMBER, CITY, CITY_BOXES, CONTAINERS, DISTRICTS, type DistrictId, FLAT_GROUND, HILL, HOLES, LAMPS, LANDMARKS,
  PAVEMENT, PIER_DECK, PORTALS, ROAD_HALF, TERRAIN, TUNNEL, TUNNEL_LIGHTS, XS, ZS, blockColourIndex, hasEast, hasSouth,
} from './city';
import { FACADE_FRAGMENT, FACADE_VERTEX, FACADE_VERTEX_HEAD, STYLE, buildingDetail, buildingStyle, landmarkStyles } from './cityDetail';
import { HASH, NOISE, getNoise } from './noise';
import { WATER_LEVEL } from './pier9';
import type { Loader } from './streaming';
import type { BoxKind, Vec3 } from './testArea';

/** One grey box to draw. */
export interface DrawnBox {
  at: Vec3;
  size: Vec3;
  colour: string;
  rotation?: Vec3;
  /** How the shader paints it, from STYLE. Plain when left out. */
  style?: number;
}

// ---------------------------------------------------------------- what to draw

/** How far a lamp hangs out from its post. */
export const LAMP_REACH = 1.8;

const upright = (p: { x: number; y: number; z: number; w: number; h: number; d: number; colour: string }): DrawnBox => ({
  at: [p.x, p.y + p.h / 2, p.z], size: [p.w, p.h, p.d], colour: p.colour,
});

/** The big shapes of a district, which are visible from far away. */
export function bigBoxes(id: DistrictId): DrawnBox[] {
  return [
    ...BUILDINGS.filter((b) => b.district === id).map((b) => ({ ...upright(b), style: buildingStyle(id) })),
    ...CONTAINERS.filter((b) => b.district === id).map((b) => ({ ...upright(b), style: STYLE.container })),
  ];
}

/** Everything in a district, as seen from close by. Landmarks are not here, because they are always drawn. */
export function nearBoxes(id: DistrictId): DrawnBox[] {
  if (id === 'tunnels') return TUNNEL_LIGHTS.map((at) => ({ at: [at[0], at[1] + 0.15, at[2]], size: [0.9, 0.12, 0.9], colour: '#f4fff0' }));
  const posts = LAMPS.filter((l) => l.district === id).flatMap((l): DrawnBox[] => [
    { at: [l.x, l.y + 3.5, l.z], size: [0.18, 7, 0.18], colour: '#30363b' },
    {
      at: [l.x + (l.dx * LAMP_REACH) / 2, l.y + 7, l.z + (l.dz * LAMP_REACH) / 2],
      size: [0.14 + Math.abs(l.dx) * LAMP_REACH, 0.14, 0.14 + Math.abs(l.dz) * LAMP_REACH],
      colour: '#30363b',
    },
  ]);
  // Parts that cast shadows come first, so the shadow pass can stop before the rest.
  const details = BUILDINGS.filter((b) => b.district === id).flatMap(buildingDetail);
  return [...bigBoxes(id), ...posts, ...details.filter(castsShadow), ...details.filter((b) => !castsShadow(b))];
}

/** Whether a part is big enough for its shadow to be noticed. */
export const castsShadow = (b: DrawnBox): boolean => {
  const [small, middle] = [...b.size].sort((p, q) => p - q) as [number, number, number];
  return small * middle > 0.25;
};

const KIND_COLOURS: Partial<Record<BoxKind, string>> = { ground: '#54585a', ramp: '#565a5c', wall: '#6a6f70', solid: '#7a7466', barrier: '#5d6163' };
const LAND = 1600;

/** Tunnels, pier, outer walls and the dark land around the city. Always drawn. */
export function fixedBoxes(): DrawnBox[] {
  const out: DrawnBox[] = [];
  for (const b of CITY_BOXES) {
    // The flat ground is part of the ground mesh.
    if (b.id.startsWith('ground-')) continue;
    const colour = b.id === 'deck' ? '#5f5140' : KIND_COLOURS[b.kind]!;
    // Barriers reach higher than they look, so that nothing can jump over them.
    if (b.kind === 'barrier') out.push({ at: [b.position[0], 0.5, b.position[2]], size: [b.size[0], 1, b.size[2]], colour });
    else out.push({ at: b.position, size: b.size, colour, rotation: b.rotation });
  }
  const slab = (x0: number, x1: number, z0: number, z1: number, bottom: number, top: number, colour: string) =>
    out.push({ at: [(x0 + x1) / 2, (bottom + top) / 2, (z0 + z1) / 2], size: [x1 - x0, top - bottom, z1 - z0], colour });
  // The face of the quay, and land beyond the walls for the view from the hill.
  slab(CITY.x0, CITY.x1, 0, 1, -6, -0.1, '#565b5d');
  slab(-LAND, CITY.x0 - 1, 0, LAND, -6, -0.6, '#24292c');
  slab(CITY.x1 + 1, LAND, 0, LAND, -6, -0.6, '#24292c');
  slab(CITY.x0 - 1, CITY.x1 + 1, CITY.z1 + 1, LAND, -6, -0.6, '#24292c');
  for (let z = PIER_DECK.z0 + 4; z < 0; z += 9) {
    for (const x of [PIER_DECK.x0 + 1, PIER_DECK.x1 - 1]) out.push({ at: [x, -3.5, z], size: [0.45, 5, 0.45], colour: '#4a4034' });
  }
  return out;
}

export function landmarkBoxes(): DrawnBox[] {
  const styles = landmarkStyles();
  return LANDMARKS.flatMap((l) => l.parts.map(upright)).map((b, i) => ({ ...b, style: styles[i]! }));
}

/** A lit band round each landmark at the height of its light. */
export function lanternBoxes(): DrawnBox[] {
  return LANDMARKS.map((l) => {
    const part = l.parts.filter((p) => p.y <= l.light.y && p.y + p.h >= l.light.y).sort((a, b) => b.w - a.w)[0];
    const [x, z, w, d] = part ? [part.x, part.z, part.w, part.d] : [l.x, l.z, 1, 1];
    return { at: [x, l.light.y, z], size: [Math.max(2, w + 0.3), 2.4, Math.max(2, d + 0.3)], colour: l.light.colour };
  });
}

// ---------------------------------------------------------------- ground

/** Flat ground and the hill in one mesh. Roads are painted on by its material, so there are no layers to flicker. */
export function groundShape(): BufferGeometry {
  // Neighbours overlap a little, so that no thin gaps show between them. Overlaps look the same from either piece.
  const lap = 0.02;
  const flat = FLAT_GROUND.map((r) => ({
    x0: Math.max(CITY.x0, r.x0 - lap), x1: Math.min(CITY.x1, r.x1 + lap), z0: Math.max(CITY.z0, r.z0 - lap), z1: Math.min(CITY.z1, r.z1 + lap),
  }));
  const start = flat.length * 4;
  const position = new Float32Array(start * 3 + TERRAIN.vertices.length);
  const index = new Uint32Array(flat.length * 6 + TERRAIN.indices.length);
  flat.forEach((r, i) => {
    position.set([r.x0, 0, r.z0, r.x1, 0, r.z0, r.x0, 0, r.z1, r.x1, 0, r.z1], i * 12);
    const a = i * 4;
    index.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], i * 6);
  });
  position.set(TERRAIN.vertices, start * 3);
  TERRAIN.indices.forEach((v, i) => (index[flat.length * 6 + i] = v + start));
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setIndex(new BufferAttribute(index, 1));
  g.computeVertexNormals();
  return g;
}

/**
 * One dot per crossing: red when a road runs south from it, green when one runs east, and blue for the
 * district of the block to its south-east. The first row is the strip along the quay.
 */
export function blockMap(): DataTexture {
  const [w, h] = [XS.length, ZS.length + 1];
  const data = new Uint8Array(w * h * 4);
  for (let row = 0; row < h; row++) {
    for (let i = 0; i < w; i++) {
      const j = row - 1;
      const south = j >= 0 && hasSouth(i, j);
      const east = j >= 0 && hasEast(i, j);
      data.set([south ? 255 : 0, east ? 255 : 0, blockColourIndex(Math.min(i, w - 2), Math.min(j, ZS.length - 2)), 255], (row * w + i) * 4);
    }
  }
  const t = new DataTexture(data, w, h);
  t.needsUpdate = true;
  return t;
}

const POOL_DOTS = 1024;

/** Lamplight on the city seen from above, worked out once: street lamps in red, tunnel lights in green. */
export function lampMap(): DataTexture {
  const data = new Uint8Array(POOL_DOTS * POOL_DOTS * 2);
  const sx = POOL_DOTS / (CITY.x1 - CITY.x0);
  const sz = POOL_DOTS / (CITY.z1 - CITY.z0);
  const pool = (x: number, z: number, radius: number, channel: 0 | 1) => {
    const px = (x - CITY.x0) * sx - 0.5;
    const pz = (z - CITY.z0) * sz - 0.5;
    for (let j = Math.max(0, Math.ceil(pz - radius * sz)); j <= Math.min(POOL_DOTS - 1, pz + radius * sz); j++) {
      for (let i = Math.max(0, Math.ceil(px - radius * sx)); i <= Math.min(POOL_DOTS - 1, px + radius * sx); i++) {
        const t = 1 - (((i - px) / sx) ** 2 + ((j - pz) / sz) ** 2) / (radius * radius);
        const at = (j * POOL_DOTS + i) * 2 + channel;
        if (t > 0) data[at] = Math.min(255, data[at]! + 230 * t * t);
      }
    }
  };
  for (const l of LAMPS) pool(l.x + l.dx * LAMP_REACH, l.z + l.dz * LAMP_REACH, 11, 0);
  for (const [x, , z] of TUNNEL_LIGHTS) pool(x, z, x === CHAMBER.x && z === CHAMBER.z ? 22 : 12, 1);
  const t = new DataTexture(data, POOL_DOTS, POOL_DOTS, RGFormat);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- shaders

const num = (v: number) => v.toFixed(4);
const vec2 = (x: number, y: number) => `vec2(${num(x)}, ${num(y)})`;
const rgb = (hex: string) => `vec3(${new Color(hex).toArray().map(num).join(', ')})`;

/** Height of the ground, and whether a place lies in the open cut of a ramp. Shared with the rain. */
export const GROUND_GLSL = /* glsl */ `
  float hillAt(vec2 p) {
    float t = max(0.0, 1.0 - length(p - ${vec2(HILL.x, HILL.z)}) / ${num(HILL.radius)});
    return ${num(HILL.height)} * t * t * (3.0 - 2.0 * t);
  }
  bool inCut(vec2 p) {
    return ${HOLES.map((r) => `(all(greaterThan(p, ${vec2(r.x0, r.z0)})) && all(lessThan(p, ${vec2(r.x1, r.z1)})))`).join('\n      || ')};
  }
`;

/** Ground tint of each district, in the order of DISTRICTS. */
const TINTS: Record<DistrictId, string> = {
  harbour: '#5a6d78', 'old-town': '#75614f', docklands: '#77693f', civic: '#5f6985', heights: '#5a7352', tunnels: '#54585a',
};

const ROADS = /* glsl */ `
  uniform highp sampler2D tBlocks;
  vec4 crossing(ivec2 c) {
    return c.x < 0 || c.y < 0 ? vec4(0.0) : texelFetch(tBlocks, ivec2(c.x, c.y + 1), 0);
  }
  // Keeps the nearest road: distance from its middle, and the size of a pixel measured the same way.
  /** How much standing water covers this place. Set by cityGround. */
  float puddle = 0.0;
  uniform float uWet;
  void nearer(inout vec2 road, float a, float b, vec2 pixel) {
    float d = max(a, b);
    if (d < road.x) road = vec2(d, a > b ? pixel.x : pixel.y);
  }
  float within(vec2 road, float edge) {
    return clamp((edge - road.x) / road.y + 0.5, 0.0, 1.0);
  }
  float dashes(float side, float along, float pixelSide, float pixelAlong) {
    if (along < ${num(PAVEMENT + 5)}) return 0.0;
    float line = clamp((0.08 - side) / pixelSide + 0.5, 0.0, 1.0) * min(1.0, 0.16 / pixelSide);
    float gap = abs(fract(along / 6.0) - 0.5) * 6.0;
    return line * clamp((1.5 - gap) / max(pixelAlong, 0.01) + 0.5, 0.0, 1.0);
  }
  // White bars to walk over and a line to stop at, on one arm of a crossing.
  float zebra(float side, float along, float pixelSide, float pixelAlong) {
    float bars = clamp((0.27 - abs(fract(side / 1.1) - 0.5) * 1.1) / pixelSide + 0.5, 0.0, 1.0);
    float across = clamp((1.4 - abs(along - ${num(PAVEMENT + 1.8)})) / pixelAlong + 0.5, 0.0, 1.0);
    float stop = clamp((0.17 - abs(along - ${num(PAVEMENT + 4.2)})) / pixelAlong + 0.5, 0.0, 1.0) * step(0.15, side);
    return max(mix(bars, 0.5, smoothstep(0.3, 1.0, pixelSide)) * across, stop);
  }
  vec3 cityGround(vec2 at) {
    vec2 pixel = max(fwidth(at), vec2(0.002));
    vec2 origin = ${vec2(XS[0], ZS[0])};
    vec2 block = ${vec2(XS[1] - XS[0], ZS[1] - ZS[0])};
    vec2 grid = (at - origin) / block;
    vec2 closest = clamp(floor(grid + 0.5), vec2(0.0), ${vec2(XS.length - 1, ZS.length - 1)});
    ivec2 n = ivec2(closest);
    vec2 p = at - origin - closest * block;
    bool south = crossing(n).r > 0.5;
    bool east = crossing(n).g > 0.5;
    bool north = crossing(n - ivec2(0, 1)).r > 0.5;
    bool west = crossing(n - ivec2(1, 0)).g > 0.5;
    vec2 road = vec2(1000.0, 1.0);
    if (south) nearer(road, abs(p.x), max(0.0, -p.y), pixel);
    if (north) nearer(road, abs(p.x), max(0.0, p.y), pixel);
    if (east) nearer(road, max(0.0, -p.x), abs(p.y), pixel);
    if (west) nearer(road, max(0.0, p.x), abs(p.y), pixel);
    // Short roads to the tunnel ramps.
    vec2 q;
${PORTALS.map((p) => {
  const hx = p.dx ? Math.abs(p.top[0] - p.road[0]) / 2 : TUNNEL.halfWidth;
  const hz = p.dz ? Math.abs(p.top[1] - p.road[1]) / 2 : TUNNEL.halfWidth;
  const middle = vec2((p.top[0] + p.road[0]) / 2, (p.top[1] + p.road[1]) / 2);
  return `    q = abs(at - ${middle}) - ${vec2(hx - ROAD_HALF, hz - ROAD_HALF)};\n    nearer(road, q.x, q.y, pixel);`;
}).join('\n')}
    float lines = 0.0;
    if (p.y > 0.0 ? south : north) lines = dashes(abs(p.x), abs(p.y), pixel.x, pixel.y);
    if (p.x > 0.0 ? east : west) lines = max(lines, dashes(abs(p.y), abs(p.x), pixel.y, pixel.x));

    if (float(south) + float(north) + float(east) + float(west) > 2.5) {
      if (p.y > 0.0 ? south : north) lines = max(lines, zebra(abs(p.x), abs(p.y), pixel.x, pixel.y) * step(abs(p.x), ${num(ROAD_HALF)}));
      if (p.x > 0.0 ? east : west) lines = max(lines, zebra(abs(p.y), abs(p.x), pixel.y, pixel.x) * step(abs(p.y), ${num(ROAD_HALF)}));
    }

    ivec2 b = ivec2(clamp(floor(grid), vec2(0.0, -1.0), ${vec2(XS.length - 2, ZS.length - 2)}));
    int district = int(texelFetch(tBlocks, ivec2(b.x, b.y + 1), 0).b * 255.0 + 0.5);
    vec3 colour = ${DISTRICTS.slice(0, -1).map((d, i) => `district == ${i} ? ${rgb(TINTS[d])} : `).join('')}${rgb(TINTS.tunnels)};
    float size = max(pixel.x, pixel.y);
    float grain = fbm(at * 5.0);
    float broad = fbm(at * 0.23 + 7.0);
    float cloud = fbm(at * 0.6);
    // Yards and verges: bare earth in patches, and grit.
    colour = mix(colour, colour * vec3(1.12, 0.94, 0.74), smoothstep(0.42, 0.56, cloud));
    // Pavement slabs, each a little different, with a row of raised yellow ones for blind people.
    float near = 1.0 - smoothstep(0.08, 0.35, size);
    vec2 slab = at / 0.62;
    vec2 seam = (0.5 - abs(fract(slab) - 0.5)) * 0.62;
    vec3 paving = ${rgb('#808587')} * (1.0 + 0.32 * near * (hash21(floor(slab)) - 0.5));
    float middle = road.x - ${num((ROAD_HALF + PAVEMENT) / 2)};
    vec2 studs = fract(at / 0.155) - 0.5;
    vec3 yellow = ${rgb('#8d7434')} * (0.85 + 0.4 * (1.0 - smoothstep(0.25, 0.35, length(studs))) * (1.0 - smoothstep(0.02, 0.08, size)));
    paving = mix(paving, yellow, 0.5 * clamp((0.31 - abs(middle)) / road.y + 0.5, 0.0, 1.0));
    paving *= 1.0 - 0.5 * near * (1.0 - smoothstep(0.012, 0.03 + size, min(seam.x, seam.y)));
    colour = mix(colour, paving, within(road, ${num(PAVEMENT)}));
    // Kerb stones, painted black and white in turn.
    float turn = (at.x + at.y) / 2.4;
    float stone = clamp((abs(fract(turn) - 0.5) - 0.25) * 2.4 / size + 0.5, 0.0, 1.0);
    vec3 kerb = mix(${rgb('#a3a7a6')}, mix(${rgb('#34383a')}, ${rgb('#b9bab2')}, stone), 1.0 - smoothstep(0.3, 1.2, size));
    colour = mix(colour, kerb, within(road, ${num(ROAD_HALF + 0.22)}));
    float tar = within(road, ${num(ROAD_HALF)});
    // Tar: worn wheel tracks, square repairs, cracks and iron covers.
    vec3 black = ${rgb('#43484c')} * (0.86 + 0.28 * grain);
    float track = 1.0 - smoothstep(0.25, 0.6, abs(abs(road.x - ${num(ROAD_HALF / 2)}) - 0.8));
    black *= 1.0 - 0.13 * track;
    vec2 plot = at / vec2(9.0, 7.0);
    vec2 inside = abs(fract(plot) - 0.5) * vec2(9.0, 7.0);
    float luck = hash21(floor(plot) + 11.0);
    vec2 reach = vec2(0.8 + luck * 9.0, 0.6 + fract(luck * 37.0) * 1.6);
    float repair = step(luck, 0.24) * clamp((reach.x - inside.x) / size + 0.5, 0.0, 1.0) * clamp((reach.y - inside.y) / size + 0.5, 0.0, 1.0);
    black = mix(black, black * 0.68, repair);
    float crack = abs(cloud - 0.47);
    black *= 1.0 - 0.24 * (1.0 - smoothstep(0.002, 0.006 + size * 0.04, crack)) * near * (1.0 - repair);
    vec2 cell = at / 19.0;
    float r = length((fract(cell) - 0.5 - (vec2(hash21(floor(cell)), hash21(floor(cell) + 5.0)) - 0.5) * 0.7) * 19.0);
    float iron = clamp((0.36 - r) / size + 0.5, 0.0, 1.0);
    vec2 cross = abs(fract(at / 0.12) - 0.5);
    black = mix(black, vec3(0.05, 0.052, 0.055) * (0.8 + 0.7 * step(0.3, max(cross.x, cross.y)) * near), iron);
    black *= 1.0 - 0.5 * near * clamp((0.035 - abs(r - 0.4)) / size + 0.5, 0.0, 1.0);
    colour = mix(colour, black, tar);
    // Paint has rubbed off in places.
    colour = mix(colour, ${rgb('#c9cac0')}, tar * lines * (0.5 + 0.5 * smoothstep(0.32, 0.5, grain)) * (1.0 - iron));
    // Water stands in the hollows, mostly along the kerb.
    float gutter = 1.0 - smoothstep(0.0, 1.3, abs(road.x - ${num(ROAD_HALF - 0.5)}));
    puddle = smoothstep(0.56, 0.6, broad + 0.09 * gutter + 0.05 * (grain - 0.5)) * uWet * (1.0 - 0.6 * smoothstep(0.0, 0.4, within(road, ${num(PAVEMENT)}) - tar));
    colour *= 1.0 - 0.5 * puddle;
    // Uneven patches, so that speed can be felt.
    return colour * (0.72 + 0.56 * cloud);
  }
`;

/** Shared by every city material. */
export const cityUniforms = {
  /** Brightness of the lamps. Goes down in Focus. */
  uLamps: { value: 1 },
  /** 0 on a dry night and 1 in full rain. */
  uWet: { value: 0 },
};

/**
 * Plain matt surfaces lit by the lamp map. No lamp is a real light, so their number costs nothing.
 * - ground: roads painted on, by position in the world.
 * - solid: buildings and all other boxes.
 * - landmark: never hidden by fog completely. Far away it stays as a dark shape.
 */
export function cityMaterial(kind: 'ground' | 'solid' | 'landmark', lamps: DataTexture, blocks: DataTexture | null = null): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.9 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, cityUniforms, { tLamps: { value: lamps }, tNoise: getNoise() });
    if (kind === 'ground') Object.assign(shader.uniforms, { tBlocks: { value: blocks } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCity;\n${kind === 'ground' ? '' : FACADE_VERTEX_HEAD}`)
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
        vec4 cityAt = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cityAt = instanceMatrix * cityAt;
        #endif
        vCity = (modelMatrix * cityAt).xyz;
        ${kind === 'ground' ? '' : FACADE_VERTEX}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCity;
        uniform sampler2D tLamps;
        uniform float uLamps;
        ${GROUND_GLSL}
        ${NOISE}
        ${kind === 'ground' ? HASH + ROADS : HASH + FACADE_FRAGMENT}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        {
          vec2 pools = texture2D(tLamps, (vCity.xz - ${vec2(CITY.x0, CITY.z0)}) / ${vec2(CITY.x1 - CITY.x0, CITY.z1 - CITY.z0)}).rg;
          float above = vCity.y - hillAt(vCity.xz);
          float street = pools.r * exp(-max(0.0, above) * 0.2) * smoothstep(-1.5, -0.2, above);
          float tunnel = pools.g * (1.0 - smoothstep(-3.0, -1.0, vCity.y));
          ${kind === 'ground' ? 'street *= 1.0 - 0.6 * puddle;' : ''}
          totalEmissiveRadiance += diffuseColor.rgb * uLamps * (street * vec3(1.5, 0.86, 0.4) + tunnel * vec3(0.72, 0.95, 0.8));
          ${kind === 'ground' ? `
          // Puddles mirror the night sky, most when seen from low down, and stretch the light of the lamps.
          float low = 1.0 - clamp(dot(normalize(vViewPosition), viewMatrix[1].xyz), 0.0, 1.0);
          float mirror = puddle * (0.06 + 0.94 * pow(low, 4.0));
          totalEmissiveRadiance += mirror * (vec3(0.03, 0.05, 0.075) + uLamps * pools.r * vec3(0.22, 0.12, 0.05));` : 'totalEmissiveRadiance += windowGlow * uLamps;'}
        }`,
      );
    if (kind === 'ground') {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= cityGround(vCity.xz);',
      ).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.36, puddle);');
    } else {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nvec3 windowGlow;\ndiffuseColor.rgb = facade(diffuseColor.rgb, windowGlow);',
      );
    }
    if (kind === 'landmark') {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <fog_fragment>',
        /* glsl */ `
        #ifdef USE_FOG
          float haze = smoothstep(fogNear, fogFar, vFogDepth);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * (1.0 - 0.5 * haze), haze);
        #endif`,
      );
    }
  };
  material.customProgramCacheKey = () => `city-${kind}`;
  return material;
}

// ---------------------------------------------------------------- meshes

const scratch = { m: new Matrix4(), p: new Vector3(), q: new Quaternion(), s: new Vector3(), c: new Color(), e: new Euler() };

/** Writes one box into a mesh of many. */
function setBox(mesh: InstancedMesh, i: number, b: DrawnBox): void {
  const { m, p, q, s, c, e } = scratch;
  if (b.rotation) q.setFromEuler(e.set(...b.rotation));
  else q.identity();
  mesh.setMatrixAt(i, m.compose(p.set(...b.at), q, s.set(...b.size)));
  mesh.setColorAt(i, c.set(b.colour));
}

/** A box with a style for each instance. Every mesh has its own copy, so it can be thrown away with the mesh. */
function styledBox(box: BoxGeometry, boxes: readonly DrawnBox[]): BufferGeometry {
  const g = box.clone();
  g.setAttribute('aStyle', new InstancedBufferAttribute(Float32Array.from(boxes, (b) => b.style ?? 0), 1));
  return g;
}

/** Boxes written in one step. */
const BATCH = 60;

/** Everything drawn in the city except glows, rain and sky. Made once, and shared by all districts. */
export function createCityMeshes() {
  const box = new BoxGeometry(1, 1, 1);
  const shape = groundShape();
  const blocks = blockMap();
  const lamps = lampMap();
  const ground = cityMaterial('ground', lamps, blocks);
  const solid = cityMaterial('solid', lamps);
  const landmark = cityMaterial('landmark', lamps);
  const sea = new MeshStandardMaterial({ color: '#16262f', roughness: 0.25 });
  const lantern = new MeshBasicMaterial({ fog: false });

  const many = (boxes: readonly DrawnBox[], material: MeshStandardMaterial | MeshBasicMaterial) => {
    const mesh = new InstancedMesh(styledBox(box, boxes), material, boxes.length);
    boxes.forEach((b, i) => setBox(mesh, i, b));
    mesh.computeBoundingSphere();
    return mesh;
  };
  const fixed = many(fixedBoxes(), solid);
  const towers = many(landmarkBoxes(), landmark);
  const lanterns = many(lanternBoxes(), lantern);
  for (const m of [fixed, towers]) m.castShadow = m.receiveShadow = true;

  /** One mesh per district for when it is not loaded. The same boxes as close by, so changing over cannot be seen. */
  const far = new Map<DistrictId, InstancedMesh>();
  for (const id of DISTRICTS) {
    const boxes = bigBoxes(id);
    if (boxes.length > 0) far.set(id, many(boxes, solid));
  }
  // Prepared here rather than while driving, so loading only copies numbers.
  const near = Object.fromEntries(DISTRICTS.map((id) => [id, nearBoxes(id)])) as Record<DistrictId, DrawnBox[]>;

  /** The drawn half of loading a district. */
  const loader = (add: (mesh: InstancedMesh) => void): Loader =>
    function* (id) {
      const boxes = near[id];
      const mesh = new InstancedMesh(styledBox(box, boxes), solid, boxes.length);
      mesh.castShadow = mesh.receiveShadow = true;
      const casting = boxes.findLastIndex(castsShadow) + 1;
      mesh.onBeforeShadow = () => void (mesh.count = casting);
      mesh.onAfterShadow = () => void (mesh.count = boxes.length);
      for (let i = 0; i < boxes.length; i++) {
        setBox(mesh, i, boxes[i]!);
        if (i % BATCH === BATCH - 1) yield;
      }
      mesh.computeBoundingSphere();
      yield;
      // Both in the same step, so there is never a frame with neither.
      add(mesh);
      const shapeFar = far.get(id);
      if (shapeFar) shapeFar.visible = false;
      return () => {
        if (shapeFar) shapeFar.visible = true;
        mesh.removeFromParent();
        mesh.dispose();
        mesh.geometry.dispose();
      };
    };

  return {
    ground: { shape, material: ground },
    sea: { shape: box, material: sea, at: [0, WATER_LEVEL - 0.5, -LAND / 2] as const, size: [LAND * 2, 1, LAND] as const },
    /** Always in the scene. */
    always: [fixed, towers, lanterns, ...far.values()],
    far,
    loader,
    /** Wet ground is darker and shinier. */
    wet(rain: number) {
      cityUniforms.uWet.value = rain;
      ground.color.setScalar(1 - 0.32 * rain);
      ground.roughness = 0.92 - 0.5 * rain;
      solid.roughness = landmark.roughness = 0.9 - 0.3 * rain;
    },
    dispose() {
      for (const m of [fixed, towers, lanterns, ...far.values()]) {
        m.dispose();
        m.geometry.dispose();
      }
      for (const d of [box, shape, blocks, lamps, ground, solid, landmark, sea, lantern]) d.dispose();
    },
  };
}

// ---------------------------------------------------------------- moonlight

/** Direction from the ground to the moon. */
export const MOON = new Vector3(38, 72, -44).normalize();
export const MOON_REACH = 55;
const RIGHT = new Vector3(0, 1, 0).cross(MOON).normalize();
const UP = MOON.clone().cross(RIGHT);

/** The middle of the shadows: near the player, but moved only by whole dots of the shadow picture, so edges keep still. */
export function shadowCentre(x: number, y: number, z: number, dots: number, out: Vector3): Vector3 {
  const dot = (MOON_REACH * 2) / dots;
  out.set(x, y, z);
  const a = Math.round(out.dot(RIGHT) / dot) * dot;
  const b = Math.round(out.dot(UP) / dot) * dot;
  const c = out.dot(MOON);
  return out.set(0, 0, 0).addScaledVector(RIGHT, a).addScaledVector(UP, b).addScaledVector(MOON, c);
}
