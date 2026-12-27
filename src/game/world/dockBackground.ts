import { CanvasTexture, Color, Float32BufferAttribute, Matrix4, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Kit, P } from './dockKit';
import { type Pictures, northFace } from './dockPictures';
import { CONTAINERS, CRANES, GATEWAY, LAMPS, LORRIES, ROAD, ROAD_LINE, ROAD_LENGTH, WAREHOUSES, YARD, beside, roadAt } from './pier9';

/** What stands behind the first row of warehouses: flat-roofed houses, blue iron sheds, the refinery, Ross Hill, power lines and trees. Nobody can get there. */

/** The waste ground out there lies a little lower than the yard. */
const GROUND = -0.35;

const toRoad = (x: number, z: number) => Math.min(...ROAD_LINE.map((p) => Math.hypot(p.x - x, p.z - z))) - ROAD.wall;
const toYard = (x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x) - YARD.halfWidth), Math.max(0, z - YARD.south, -z));

function luck(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

interface Shed {
  x: number;
  z: number;
  yaw: number;
  wide: number;
  deep: number;
  high: number;
}

/** The refinery is on the inland side and Ross Hill beside the old port, as in the real city. */
export const LANDMARKS = {
  tanks: [[-112, 74], [-136, 82], [-118, 98], [-143, 106]],
  chimneys: [[-160, 128], [-150, 146]],
  flares: [[-172, 100]],
  tower: [104, 58],
  rossHill: [118, 150],
} as const;

const SHEDS: readonly Shed[] = (() => {
  const r = luck(29);
  const out: Shed[] = [];
  for (let z = 18; z < 285; z += 23) {
    for (let x = -205; x < 180; x += 27) {
      const [px, pz] = [x + (r() - 0.5) * 8, z + (r() - 0.5) * 7];
      const shed = { x: px, z: pz, yaw: 0, wide: 16 + r() * 10, deep: 11 + r() * 6, high: 4.5 + r() * 7 };
      const near = Math.min(toRoad(px, pz), toYard(px, pz));
      if (near < 22 || near > 105) continue;
      if ([...WAREHOUSES, ...CRANES].some((w) => Math.hypot(w.x - px, w.z - pz) < 24)) continue;
      const marks = [...LANDMARKS.tanks, ...LANDMARKS.chimneys, ...LANDMARKS.flares, LANDMARKS.tower];
      if (marks.some(([mx, mz]) => Math.hypot(mx - px, mz - pz) < 23)) continue;
      if (Math.hypot(LANDMARKS.rossHill[0] - px, LANDMARKS.rossHill[1] - pz) < 72 || Math.hypot(GATEWAY.x - px, GATEWAY.z - pz) < 28) continue;
      // The front looks at the nearest road or the yard.
      const goal = toYard(px, pz) < toRoad(px, pz) ? { x: 0, z: 18 } : ROAD_LINE.reduce((a, b) => (Math.hypot(a.x - px, a.z - pz) < Math.hypot(b.x - px, b.z - pz) ? a : b));
      out.push({ ...shed, yaw: Math.atan2(px - goal.x, pz - goal.z) + (r() - 0.5) * 0.12 });
    }
  }
  return out;
})();

const frameOf = (s: Shed) => new Matrix4().makeRotationY(s.yaw).setPosition(s.x, GROUND, s.z);

export function background(k: Kit) {
  for (const [i, s] of SHEDS.entries()) {
    k.frame = frameOf(s);
    const [w, d, h] = [s.wide / 2, s.deep / 2, s.high];
    const kind = i % 4;
    if (kind === 1) {
      // A shed of iron sheets, most of them blue, with a sloping roof.
      const wall = ['#4f7488', '#7c8a86', '#5b7f6d'][i % 3]!;
      const up = 1.6 + s.deep * 0.13;
      k.with('iron', () => {
        k.box([s.wide, h, s.deep], [0, h / 2, 0], wall);
        for (const e of [-1, 1]) k.faces([[[-w - 0.3, h - 0.1, e * (d + 0.4)], [w + 0.3, h - 0.1, e * (d + 0.4)], [w + 0.3, h + up, 0], [-w - 0.3, h + up, 0]]], [0, d, e * up], ['#3a6f98', '#77766e', '#3a6f98'][(i >> 2) % 3]!);
        for (const e of [-1, 1]) k.faces([[[e * w, h, -d], [e * w, h, d], [e * w, h + up, 0.01], [e * w, h + up, -0.01]]], [e, 0, 0], wall);
      });
      for (let j = 0; j < 3; j++) k.turned([[0.3, 0], [0.3, 0.5], [0.45, 0.7], [0.001, 1]], [-w * 0.6 + j * w * 0.5, h + up - 0.1, 0], '#697174', 6);
      continue;
    }
    // Houses and offices: lime-washed walls, thin slabs over every floor, a parapet, a stair room and black water tanks.
    const wall = ['#bfae84', '#b98f7c', '#93abb0', '#c2a75e', '#9fb08f', '#c9c3b2'][i % 6]!;
    k.with('concrete', () => {
      k.box([s.wide, h, s.deep], [0, h / 2, 0], wall);
      for (let y = 3.1; y < h - 1; y += 3.1) k.box([s.wide + 0.9, 0.14, s.deep + 0.9], [0, y, 0], '#a39f92');
      k.box([s.wide + 0.5, 0.2, s.deep + 0.5], [0, h, 0], '#a39f92');
      for (const e of [-1, 1]) {
        k.box([s.wide, 0.8, 0.14], [0, h + 0.45, e * (d - 0.07)], wall);
        k.box([0.14, 0.8, s.deep], [e * (w - 0.07), h + 0.45, 0], wall);
      }
      k.box([3.2, 2.5, 3], [w * 0.45, h + 1.3, 0], wall);
      k.box([3.7, 0.14, 3.5], [w * 0.45, h + 2.6, 0], '#a39f92');
    });
    for (let j = 0; j < 1 + (i % 3); j++) k.turned([[0.7, 0], [0.7, 1.1], [0.35, 1.35], [0.001, 1.4]], [-w * 0.6 + j * 1.8, h + 0.1, d * 0.3], '#15181a', 10);
    // Bars that stick up for a floor that nobody has built yet.
    if (i % 3 === 0) for (const x of [-1, 1]) for (const z of [-1, 1]) k.beam([x * (w - 0.3), h, z * (d - 0.3)], [x * (w - 0.3), h + 1.9, z * (d - 0.3)], 0.14, '#6d4a36');
  }
  k.frame = null;

  // Concrete poles along the road, with wires that sag between them.
  const poles: P[] = [];
  for (let along = 6; along < ROAD_LENGTH - 14; along += 27) {
    const p = roadAt(along);
    const [x, z] = beside(p, 7.35);
    const yaw = p.yaw;
    poles.push([x, 0, z]);
    const across = (o: number, y: number): P => [x + Math.cos(yaw) * o, y, z - Math.sin(yaw) * o];
    k.with('concrete', () => {
      k.bar([x, GROUND, z], [x, 9.6, z], 0.14, '#98958a', 7);
      for (const y of [9.1, 8.3]) k.beam(across(-0.95, y), across(0.95, y), 0.1, '#5a5f60', 0.13);
    });
    for (const o of [-0.8, 0, 0.8]) for (const y of [9.1, 8.3]) if (o || y > 9) k.turned([[0.05, 0], [0.07, 0.08], [0.03, 0.17]], across(o, y + 0.06), '#93a29c', 6);
    if (poles.length % 3 === 2) k.bar(across(0.3, 7.1), across(0.3, 7.95), 0.27, '#5f6a6b', 9);
  }
  for (let i = 1; i < poles.length; i++) {
    const [a, b] = [poles[i - 1]!, poles[i]!];
    for (const [o, y] of [[-0.8, 9.3], [0.8, 9.3], [-0.8, 8.5], [0.8, 8.5]] as const) {
      const at = (t: number): P => [a[0] + (b[0] - a[0]) * t + o * 0.9, y - 4 * 0.75 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      for (let j = 0; j < 5; j++) k.beam(at(j / 5), at((j + 1) / 5), 0.024, '#0d1012');
    }
  }
}

/** Rows of small windows, a few of them lit. */
export function backgroundWindows(glass: Pictures) {
  const r = luck(17);
  for (const s of SHEDS) {
    const frame = frameOf(s);
    const across = Math.floor(s.wide / 2.6);
    for (let floor = 0; floor < Math.floor(s.high / 3.1); floor++) {
      for (let i = 0; i < across; i++) {
        const luckyRoom = r();
        if (luckyRoom > 0.86) continue;
        const lit = luckyRoom < 0.2;
        glass.put(lit ? (luckyRoom < 0.035 ? 'cold' : 'pane') : 'night', 1.25, 1.35, northFace(frame, -s.wide / 2 + 1.4 + i * 2.6, 2 + floor * 3.1, -s.deep / 2 - 0.03), { age: lit ? 1 + r() : 0.12 });
      }
    }
  }
}

export const STACK_LIGHTS = LANDMARKS.chimneys.map(([x, z]) => [x, 48.2, z] as const);

/** Three leafy trees, a bush and a strip of weeds, on a clear picture. */
function treeTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const r = luck(41);
  const branch = (x: number, y: number, angle: number, long: number, thick: number, leaf: number, left: number, right: number) => {
    const [x2, y2] = [x + Math.cos(angle) * long, y + Math.sin(angle) * long];
    ctx.strokeStyle = '#2a2521';
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo((x + x2) / 2 + (r() - 0.5) * long * 0.3, (y + y2) / 2, x2, y2);
    ctx.stroke();
    if (thick < 1.7) {
      if (leaf > 0) for (let i = 0; i < leaf; i++) {
        ctx.fillStyle = ['#3d4f2c', '#4c5a30', '#2e4028', '#5a5f34'][Math.floor(r() * 4)]!;
        ctx.beginPath();
        ctx.arc(x2 + (r() - 0.5) * 17, y2 + (r() - 0.5) * 17, 1.6 + r() * 3.2, 0, 7);
        ctx.fill();
      }
      return;
    }
    const n = thick > 6 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const next = angle + ((i + 0.5) / n - 0.5) * 1.5 + (r() - 0.5) * 0.35;
      const reach = long * (0.66 + r() * 0.2);
      const end = x2 + Math.cos(next) * reach;
      if (end > left + 6 && end < right - 6) branch(x2, y2, next, reach, thick * 0.6, leaf, left, right);
    }
  };
  ctx.lineCap = 'round';
  branch(128, 384, -Math.PI / 2, 104, 13, 9, 0, 256);
  branch(384, 384, -Math.PI / 2 + 0.06, 92, 12, 11, 256, 512);
  branch(640, 384, -Math.PI / 2 - 0.05, 96, 10, 9, 512, 768);
  // A bush of many thin stems.
  for (let i = 0; i < 9; i++) branch(896 + (i - 4) * 7, 384, -Math.PI / 2 + (i - 4) * 0.17, 72 + r() * 40, 3.6, 10, 768, 1024);
  // Weeds and dead grass.
  for (let i = 0; i < 1500; i++) {
    const [x, tall] = [r() * 1024, 18 + r() ** 2 * 92];
    ctx.strokeStyle = ['#4b5a34', '#5e6638', '#37482e', '#6b6842', '#2c3d28'][Math.floor(r() * 5)]!;
    ctx.lineWidth = 1 + r() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, 512);
    ctx.quadraticCurveTo(x + (r() - 0.5) * 12, 512 - tall * 0.6, x + (r() - 0.5) * 46, 512 - tall);
    ctx.stroke();
  }
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Coconut palms along the road and round the yard. */
export function palms(): Matrix4[] {
  const r = luck(53);
  const out: Matrix4[] = [];
  const things = [...SHEDS.map((s) => ({ ...s, keep: 11 })), ...WAREHOUSES.map((w) => ({ ...w, keep: 12 })), ...[...CONTAINERS, ...LORRIES].map((c) => ({ ...c, keep: 5 })), ...CRANES.map((c) => ({ ...c, keep: 13 })), { ...GATEWAY, keep: 15 }];
  for (let tries = 0; tries < 600 && out.length < 26; tries++) {
    const [x, z] = [-110 + r() * 210, 6 + r() * 230];
    const near = Math.min(toRoad(x, z), toYard(x, z));
    if (near < 3.4 || near > 30 || things.some((t) => Math.hypot(t.x - x, t.z - z) < t.keep)) continue;
    if (out.some((m) => Math.hypot(m.elements[12]! - x, m.elements[14]! - z) < 4)) continue;
    const size = 0.85 + r() * 0.5;
    out.push(new Matrix4().makeRotationY(r() * 7).scale(new Vector3(size, size, size)).setPosition(x, GROUND, z));
  }
  return out;
}

/** Trees and weeds as crossed cards: two triangles each. */
export function trees() {
  const r = luck(71);
  const list: PlaneGeometry[] = [];
  const card = (u: number, v: number, us: number, vs: number, w: number, h: number, x: number, y: number, z: number, yaw: number, tone: number) => {
    const g = new PlaneGeometry(w, h).translate(0, h / 2, 0).rotateY(yaw).translate(x, y, z);
    const uv = g.getAttribute('uv');
    const n = g.getAttribute('normal');
    const c = new Color().setScalar(tone);
    const colours = new Float32Array(12);
    for (let i = 0; i < 4; i++) {
      uv.setXY(i, u + uv.getX(i) * us, v + uv.getY(i) * vs);
      // Lit from above like a round tree, not like a flat card.
      n.setXYZ(i, 0, 1, 0);
      c.toArray(colours, i * 3);
    }
    g.setAttribute('color', new Float32BufferAttribute(colours, 3));
    list.push(g);
  };
  const things = [...SHEDS, ...WAREHOUSES];
  for (let tries = 0; tries < 900 && list.length < 190; tries++) {
    const [x, z] = [-150 + r() * 270, 42 + r() * 230];
    const near = Math.min(toRoad(x, z), toYard(x, z));
    if (near < 2.6 || near > 62) continue;
    if (things.some((s) => Math.hypot(s.x - x, s.z - z) < 13.5) || CONTAINERS.some((c) => Math.hypot(c.x - x, c.z - z) < 4.5)) continue;
    const kind = near < 5 ? 3 : Math.floor(r() * 4);
    const size = kind === 3 ? 2.6 + r() * 1.8 : 6.5 + r() * 5;
    const yaw = r() * Math.PI;
    for (const turn of [0, Math.PI / 2]) card(kind / 4, 0.25, 0.25, 0.75, size * 0.67, size, x, GROUND, z, yaw + turn, 0.8 + r() * 0.5);
  }
  // Weeds all along the foot of the fences, on the far side.
  for (let along = 4; along < ROAD_LENGTH - 10; along += 2.4) {
    for (const s of [-1, 1]) {
      const p = roadAt(along + r() * 1.5);
      const [x, z] = beside(p, s * (6.95 + r() * 1.3));
      if (toRoad(x, z) < 0.25 || LAMPS.some((l) => Math.hypot(l.x - x, l.z - z) < 0.3)) continue;
      card(r() * 0.7, 0, 0.28, 0.235, 3, 0.75 + r() * 0.75, x, GROUND, z, p.yaw + Math.PI / 2 + (r() - 0.5) * 0.4, 0.8 + r() * 0.5);
    }
  }
  const map = treeTexture();
  return {
    shape: mergeGeometries(list)!,
    material: new MeshStandardMaterial({ map, alphaTest: 0.35, side: 2, roughness: 0.95, vertexColors: true }),
    map,
  };
}
