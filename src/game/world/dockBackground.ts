import { CanvasTexture, Color, Float32BufferAttribute, Matrix4, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Kit, P } from './dockKit';
import { type Pictures, northFace } from './dockPictures';
import { CONTAINERS, CRANES, LAMPS, ROAD, ROAD_LINE, ROAD_LENGTH, WAREHOUSES, YARD, beside, roadAt } from './pier9';

/** What stands behind the first row of warehouses: more roofs, chimneys, a gasholder, power lines and trees. Nobody can get there. */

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

const LANDMARKS = { gasholder: [-112, 74], tower: [104, 66], stacks: [[-92, 34], [118, 104], [-128, 150]] } as const;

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
      const marks = [LANDMARKS.gasholder, LANDMARKS.tower];
      if (marks.some(([mx, mz]) => Math.hypot(mx - px, mz - pz) < 25)) continue;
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
    const brick = i % 3 !== 1;
    const wall = brick ? ['#64493f', '#6b5a4e', '#554641'][i % 3]! : ['#5f6b6a', '#6b6457', '#566470'][i % 3]!;
    k.with(brick ? 'brick' : 'iron', () => k.box([s.wide, h, s.deep], [0, h / 2, 0], wall));
    const kind = i % 4;
    if (kind === 0) {
      // Saw-tooth roof: glass to one side, slates to the other.
      const n = Math.round(s.wide / 5);
      for (let j = 0; j < n; j++) {
        const [a, b] = [-w + (j * s.wide) / n, -w + ((j + 1) * s.wide) / n];
        k.with('iron', () => {
          k.faces([[[a, h + 2, -d], [b, h, -d], [b, h, d], [a, h + 2, d]]], [1, 2, 0], '#3f4a50');
          for (const e of [-1, 1]) k.faces([[[a, h, e * d], [b, h, e * d], [a + 0.01, h + 2, e * d], [a, h + 2, e * d]]], [0, 0, e], wall);
        });
        k.faces([[[a, h, -d], [a, h, d], [a, h + 2, d], [a, h + 2, -d]]], [-1, 0, 0], '#27343b');
      }
    } else if (kind === 3) {
      k.with('concrete', () => k.box([s.wide + 0.4, 0.5, s.deep + 0.4], [0, h + 0.1, 0], '#5d605e'));
      k.box([3, 2.2, 3], [w * 0.4, h + 1.4, 0], '#4d5557');
      k.turned([[1.3, 0], [1.3, 2.4], [0.001, 3]], [-w * 0.45, h + 1.2, 0], '#5b4a3c', 9);
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.beam([-w * 0.45 + x, h + 0.2, z], [-w * 0.45 + x, h + 1.3, z], 0.15, '#3a4042');
    } else {
      const up = 1.6 + s.deep * 0.13;
      k.with('iron', () => {
        for (const e of [-1, 1]) k.faces([[[-w - 0.3, h - 0.1, e * (d + 0.4)], [w + 0.3, h - 0.1, e * (d + 0.4)], [w + 0.3, h + up, 0], [-w - 0.3, h + up, 0]]], [0, d, e * up], kind === 1 ? '#46525a' : '#54473f');
      });
      k.with(brick ? 'brick' : 'iron', () => {
        for (const e of [-1, 1]) k.faces([[[e * w, h, -d], [e * w, h, d], [e * w, h + up, 0.01], [e * w, h + up, -0.01]]], [e, 0, 0], wall);
      });
      if (brick) k.with('brick', () => k.box([0.9, 2.4, 0.9], [w * 0.6, h + up, d * 0.3], wall));
      for (let j = 0; j < 3; j++) k.turned([[0.3, 0], [0.3, 0.5], [0.45, 0.7], [0.001, 1]], [-w * 0.6 + j * w * 0.5, h + up - 0.1, 0], '#697174', 6);
    }
  }
  k.frame = null;

  // Three tall brick stacks with iron bands and a red lamp each.
  for (const [i, [x, z]] of LANDMARKS.stacks.entries()) {
    const high = [36, 44, 31][i]!;
    k.with('brick', () => k.turned([[2.1, GROUND], [1.75, high * 0.4], [1.25, high - 1.6], [1.55, high - 1.2], [1.55, high - 0.3], [1.3, high]], [x, 0, z], '#7c4c3b', 12));
    for (let y = 6; y < high - 3; y += 5) k.turned([[2.1 - (y / high) * 0.83, 0], [2.1 - (y / high) * 0.83, 0.18]], [x, y, z], '#2e2c2a', 12);
    k.with('glow', () => k.box([0.3, 0.3, 0.3], [x, high + 0.3, z], '#ff2a14'));
  }

  // The gasholder: a drum inside a ring of iron columns.
  const [gx, gz] = LANDMARKS.gasholder;
  k.with('paint', () => k.turned([[15, GROUND], [15, 9], [14.6, 9.2], [14.6, 15], [9, 16.4], [0.001, 16.9]], [gx, 0, gz], '#5d6b62', 28));
  const ring = (i: number, y: number): P => [gx + Math.cos((i / 14) * Math.PI * 2) * 16.5, y, gz + Math.sin((i / 14) * Math.PI * 2) * 16.5];
  for (let i = 0; i < 14; i++) {
    k.beam(ring(i, GROUND), ring(i, 25), 0.55, '#4a4f4d');
    for (const y of [8.5, 16.8, 25]) k.beam(ring(i, y), ring(i + 1, y), 0.3, '#4a4f4d', 0.5);
    for (const y of [0, 8.5, 16.8]) {
      k.beam(ring(i, y), ring(i + 1, y + 8.3), 0.1, '#4a4f4d');
      k.beam(ring(i + 1, y), ring(i, y + 8.3), 0.1, '#4a4f4d');
    }
  }

  // A water tower on legs.
  const [tx, tz] = LANDMARKS.tower;
  k.with('paint', () => k.turned([[0.4, 15.5], [4.4, 17.4], [4.6, 18], [4.6, 23], [4.8, 23.1], [0.001, 26]], [tx, 0, tz], '#77837e', 16));
  k.bar([tx, GROUND, tz], [tx, 16, tz], 0.4, '#5b6463', 8);
  for (let i = 0; i < 6; i++) {
    const at = (n: number, y: number, wide: number): P => [tx + Math.cos((n / 6) * Math.PI * 2) * wide, y, tz + Math.sin((n / 6) * Math.PI * 2) * wide];
    k.beam(at(i, GROUND, 5.4), at(i, 18, 4.2), 0.35, '#5b6463');
    k.beam(at(i, 8.5, 4.85), at(i + 1, 8.5, 4.85), 0.2, '#5b6463');
    k.beam(at(i, GROUND, 5.4), at(i + 1, 8.5, 4.85), 0.08, '#5b6463');
    k.beam(at(i, 8.5, 4.85), at(i + 1, 17, 4.3), 0.08, '#5b6463');
  }

  // Wooden poles along the road, with wires that sag between them.
  const poles: P[] = [];
  for (let along = 6; along < ROAD_LENGTH - 14; along += 27) {
    const p = roadAt(along);
    const [x, z] = beside(p, 7.35);
    const yaw = p.yaw;
    poles.push([x, 0, z]);
    const across = (o: number, y: number): P => [x + Math.cos(yaw) * o, y, z - Math.sin(yaw) * o];
    k.with('wood', () => {
      k.bar([x, GROUND, z], [x, 9.6, z], 0.13, '#4c3d2f', 7);
      for (const y of [9.1, 8.3]) k.beam(across(-0.95, y), across(0.95, y), 0.1, '#4c3d2f', 0.13);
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

export const STACK_LIGHTS = LANDMARKS.stacks.map(([x, z], i) => [x, [36, 44, 31][i]! + 0.3, z] as const);

/** Four bare trees and a strip of weeds, on a clear picture. */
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
        ctx.fillStyle = ['#3a4030', '#4a4a30', '#2e382c', '#57492c'][Math.floor(r() * 4)]!;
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
  branch(128, 384, -Math.PI / 2, 104, 13, 0, 0, 256);
  branch(384, 384, -Math.PI / 2 + 0.06, 92, 12, 5, 256, 512);
  branch(640, 384, -Math.PI / 2 - 0.05, 96, 10, 0, 512, 768);
  // A bush of many thin stems.
  for (let i = 0; i < 9; i++) branch(896 + (i - 4) * 7, 384, -Math.PI / 2 + (i - 4) * 0.17, 72 + r() * 40, 3.6, 7, 768, 1024);
  // Weeds and dead grass.
  for (let i = 0; i < 1500; i++) {
    const [x, tall] = [r() * 1024, 18 + r() ** 2 * 92];
    ctx.strokeStyle = ['#4b4a34', '#5e5638', '#37402e', '#6b6042', '#2c3328'][Math.floor(r() * 5)]!;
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
