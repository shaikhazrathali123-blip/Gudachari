import { Matrix4 } from 'three';
import type { Hole, Kit, P } from './dockKit';
import { type Pictures, cellShape, northFace } from './dockPictures';
import type { WallLamp } from './dockSurfaces';
import { CONTAINER } from './pier9';

/** Warehouses and containers. Both are built round their own middle, with the front to the north (-Z). */

export type Style = 'plaster' | 'iron';

const FRONT = -6;
const [EAVE, RIDGE] = [5.2, 7.4];
const [IRON, DARK, STEEL, STONE] = ['#5d676b', '#1b1f21', '#6b7276', '#8f8c82'];
/** Three loading bays. The outer two are at the height of a lorry's floor. */
const BAYS: readonly Hole[] = [-6, 0, 6].map((x) => ({ left: x - 1.7, right: x + 1.7, low: x ? 1.02 : 0, top: 3.75 }));
const WINDOWS: readonly Hole[] = [-8.85, -3, 3].map((x) => ({ left: x - 0.75, right: x + 0.75, low: 1.75, top: 3.65 }));
const DOOR: Hole = { left: 8.35, right: 9.35, low: 0, top: 2.15 };
/** Old windows in the end walls, walled up long ago. */
const BLIND: readonly Hole[] = [-3.4, 3.4].map((x) => ({ left: x - 0.7, right: x + 0.7, low: 1.5, top: 3.5 }));
/** The middle bay of an open warehouse is rolled up this far. */
const OPEN = 2.05;

export const LAMPS_ON_WALL: readonly WallLamp[] = [
  { at: [8.85, 2.62, FRONT - 0.5], power: 1 },
  { at: [-3, 4.12, FRONT - 0.62], power: 1.25 },
];

function rollerDoor(k: Kit, bay: Hole, low: number, colour: string) {
  const z = FRONT + 0.26;
  k.with('slats', () => k.faces([[[bay.left, low, z], [bay.right, low, z], [bay.right, bay.top, z], [bay.left, bay.top, z]]], [0, 0, -1], colour));
  k.box([bay.right - bay.left, 0.12, 0.07], [(bay.left + bay.right) / 2, low + 0.06, z - 0.01], DARK);
  for (const x of [bay.left + 0.05, bay.right - 0.05]) k.box([0.1, bay.top - bay.low, 0.12], [x, (bay.top + bay.low) / 2, z - 0.05], STEEL);
}

function wallLamp(k: Kit, x: number, y: number) {
  k.box([0.14, 0.2, 0.05], [x, y + 0.16, FRONT - 0.03], '#3a4144');
  k.bar([x, y + 0.2, FRONT - 0.05], [x, y + 0.36, FRONT - 0.3], 0.018, '#3a4144', 5);
  k.bar([x, y + 0.36, FRONT - 0.3], [x, y + 0.16, FRONT - 0.5], 0.018, '#3a4144', 5);
  k.turned([[0.04, 0.16], [0.09, 0.1], [0.24, 0]], [x, y + 0.02, FRONT - 0.5], '#2c4a3c', 10);
  k.with('glow', () => k.turned([[0.001, -0.07], [0.07, -0.04], [0.08, 0.02]], [x, y + 0.02, FRONT - 0.5], '#ffcf8a', 6));
}

/** `fine` adds the small things that only show from a few metres away. */
export function warehouse(k: Kit, style: Style, fine: boolean, open: boolean) {
  const solid = style === 'plaster';
  const wall = solid ? '#c4b092' : '#5f7f90';
  const holes = [...BAYS, ...WINDOWS, DOOR];
  const base = k.frame ?? new Matrix4();
  const plinth = 1.02;

  // Front.
  if (solid) {
    k.with('plaster', () => {
      k.wall({ left: -10, right: 10, low: 0, top: 5.55, z: FRONT, colour: wall, holes, deep: 0.3 });
      k.wall({ left: -7, right: 7, low: 5.55, top: 6.45, z: FRONT, colour: wall });
      // The inner two stop below the painted name.
      for (const x of [-9.8, -4.32, 4.32, 9.8]) {
        const high = Math.abs(x) > 9 ? 5.5 : 4.1;
        k.box([0.44, high, 0.14], [x, high / 2, FRONT - 0.06], wall);
      }
      // Small blocks in a row under the parapet.
      if (fine) for (let i = 0; i < 44; i++) k.box([0.115, 0.15, 0.09], [-9.68 + i * 0.45, 3.98, FRONT - 0.04], '#a3967a');
      k.box([20, 0.08, 0.12], [0, 4.1, FRONT - 0.05], '#a3967a');
    });
    k.with('concrete', () => {
      for (const s of [-1, 1]) k.box([3.3, 0.12, 0.5], [s * 8.55, 5.6, FRONT + 0.1], STONE);
      k.box([14.3, 0.13, 0.5], [0, 6.5, FRONT + 0.1], STONE);
      for (const h of holes) k.box([h.right - h.left + 0.4, 0.24, 0.06], [(h.left + h.right) / 2, h.top + 0.12, FRONT - 0.015], STONE);
      for (const x of [-9.8, 9.8]) k.box([0.56, 0.16, 0.6], [x, 5.72, FRONT + 0.08], STONE);
    });
  } else {
    k.with('plaster', () => k.wall({ left: -10, right: 10, low: 0, top: plinth, z: FRONT - 0.03, colour: '#8d8a7c', holes: holes.filter((h) => h.low < plinth).map((h) => ({ ...h, top: plinth })), deep: 0.3 }));
    k.with(fine ? 'paint' : 'iron', () =>
      k.wall({ left: -10, right: 10, low: plinth, top: EAVE, z: FRONT, colour: wall, holes: holes.map((h) => ({ ...h, low: Math.max(h.low, plinth) })), deep: 0.28, folds: fine ? { pitch: 0.25, deep: 0.045 } : undefined }));
    k.with('concrete', () => k.box([20.06, 0.07, 0.12], [0, plinth + 0.02, FRONT - 0.03], STONE));
    for (const h of holes) {
      const [w, x] = [h.right - h.left, (h.left + h.right) / 2];
      k.box([w + 0.24, 0.12, 0.09], [x, h.top + 0.06, FRONT - 0.04], IRON);
      for (const s of [h.left - 0.06, h.right + 0.06]) k.box([0.12, h.top - Math.max(h.low, 0), 0.09], [s, (h.top + h.low) / 2, FRONT - 0.04], IRON);
    }
    // Gutter under the edge of the roof.
    k.bar([-10.3, EAVE - 0.02, FRONT - 0.34], [10.3, EAVE - 0.02, FRONT - 0.34], 0.08, DARK, 6);
  }

  // A concrete apron in front, a little lower than the floor.
  k.with('concrete', () => k.box([20.4, 0.5, fine ? 7.4 : 3.7], [0, -0.27, FRONT - (fine ? 3.7 : 1.85)], '#6f7170'));

  // Sides and back.
  for (const s of [-1, 1]) {
    k.frame = base.clone().multiply(new Matrix4().makeRotationY((-s * Math.PI) / 2));
    k.with(solid ? 'plaster' : 'iron', () => {
      k.wall({ left: -6, right: 6, low: solid ? 0 : plinth, top: EAVE, z: -10, colour: wall, holes: solid ? BLIND : [], deep: 0.11 });
      if (solid) for (const h of BLIND) k.faces([[[h.left, h.low, -9.89], [h.right, h.low, -9.89], [h.right, h.top, -9.89], [h.left, h.top, -9.89]]], [0, 0, -1], '#8f8a78');
      k.faces([[[-6, EAVE, -10], [6, EAVE, -10], [0.01, RIDGE, -10], [-0.01, RIDGE, -10]]], [0, 0, -1], wall);
    });
    if (!solid) k.with('plaster', () => k.wall({ left: -6, right: 6, low: 0, top: plinth, z: -10.03, colour: '#8d8a7c' }));
    // A round fan high in the end wall, and a slatted vent.
    k.ring(0.42, 0.06, [0, 5.9, -10.03], STEEL, [0, 0, 0], fine ? 4 : 3, fine ? 16 : 10);
    k.faces([[[-0.4, 5.5, -10.02], [0.4, 5.5, -10.02], [0.4, 6.3, -10.02], [-0.4, 6.3, -10.02]]], [0, 0, -1], '#0a0c0d');
    for (let i = 0; i < 4; i++) k.box([0.76, 0.15, 0.02], [0, 5.9, -10.05], '#4b5255', [0, 0, (i * Math.PI) / 4]);
    if (fine) for (let i = 0; i < 7; i++) k.box([1, 0.05, 0.12], [0, 3 + i * 0.13, -10.04], STEEL, [0.6, 0, 0]);
    else k.with('slats', () => k.box([1, 0.9, 0.1], [0, 3.4, -10.04], STEEL));
    if (solid) k.with('concrete', () => BLIND.forEach((h) => k.box([h.right - h.left + 0.3, 0.2, 0.08], [(h.left + h.right) / 2, h.top + 0.1, -10.02], STONE)));
    k.bar([-5.6, 0, -10.1], [-5.6, EAVE, -10.1], 0.055, DARK, 6);
  }
  k.frame = base;
  k.with(solid ? 'plaster' : 'iron', () => k.faces([[[-10, 0, 6], [10, 0, 6], [10, EAVE, 6], [-10, EAVE, 6]]], [0, 0, 1], wall));

  // Roof of iron sheets with roof lights, vents and a ridge cap.
  const slope = (RIDGE - EAVE) / 6;
  const roofY = (z: number) => RIDGE + 0.1 - Math.abs(z) * slope;
  const front = solid ? FRONT + 0.2 : FRONT - 0.3;
  k.with('iron', () => {
    for (const edge of [front, 6.3]) {
      const up: P = [0, 1, Math.sign(edge) * slope];
      k.faces([[[-10.35, roofY(edge), edge], [10.35, roofY(edge), edge], [10.35, roofY(0), 0], [-10.35, roofY(0), 0]]], up, '#59656b');
      k.faces([[[-10.35, roofY(edge) - 0.09, edge], [10.35, roofY(edge) - 0.09, edge], [10.35, roofY(0) - 0.09, 0], [-10.35, roofY(0) - 0.09, 0]]], [0, -1, 0], '#22282b');
      for (const s of [-1, 1]) k.beam([s * 10.35, roofY(edge) - 0.05, edge], [s * 10.35, roofY(0) - 0.05, 0], 0.05, '#454e52', 0.2);
    }
  });
  k.box([20.8, 0.07, 0.42], [0, roofY(0) + 0.02, 0], '#4b555a');
  if (!solid) k.box([20.7, 0.14, 0.04], [0, roofY(front) - 0.03, front], '#454e52');
  const tilt = Math.atan(slope);
  for (const x of [-7, -2.4, 2.4, 7]) {
    const z = -3.1;
    k.box([1.3, 0.1, 2.3], [x, roofY(z) + 0.04, z], '#454e52', [-tilt, 0, 0]);
    k.with('glow', () => k.box([1.14, 0.03, 2.14], [x, roofY(z) + 0.1, z], x === 2.4 ? '#4a3417' : '#0d1316', [-tilt, 0, 0]));
  }
  for (const x of [-4.8, 4.8]) k.turned([[0.2, -0.1], [0.2, 0.35], [0.36, 0.45], [0.42, 0.66], [0.3, 0.86], [0.001, 0.94]], [x, roofY(0), 0], '#7b8386', fine ? 9 : 6);
  if (solid) {
    // A black water tank on a stand.
    for (const [x, z] of [[7.9, 1.1], [8.9, 1.1], [7.9, 2.1], [8.9, 2.1]] as const) k.beam([x, 6.2, z], [x, 7.7, z], 0.09, STEEL);
    k.box([1.35, 0.08, 1.35], [8.4, 7.72, 1.6], STEEL);
    k.turned([[0.62, 0], [0.64, 0.25], [0.6, 0.3], [0.64, 0.6], [0.6, 0.65], [0.62, 0.95], [0.3, 1.2], [0.22, 1.32], [0.001, 1.34]], [8.4, 7.76, 1.6], '#15181a', 14);
  } else k.bar([8.4, 5.4, -1.6], [8.4, 8.6, -1.6], 0.13, '#4a4f51', 8);

  // Bays: doors, dock edge with rubber bumpers, and steps.
  BAYS.forEach((bay, i) => {
    const x = (bay.left + bay.right) / 2;
    rollerDoor(k, bay, open && i === 1 ? OPEN : bay.low, ['#51646c', '#5f6a58', '#6d5a4a'][i]!);
    if (!bay.low) return;
    k.with('concrete', () => k.box([4.1, 0.94, 0.5], [x, 0.47, FRONT - 0.27], '#8a8a84'));
    k.with('dull', () => {
      for (const s of [-1.35, 1.35]) {
        k.box([0.28, 0.56, 0.14], [x + s, 0.66, FRONT - 0.58], '#121314');
        // A black hood that keeps rain off the goods.
        k.box([0.24, 2.95, 0.42], [x + s * 1.33, 2.5, FRONT - 0.2], '#17191b');
      }
      k.box([3.84, 0.34, 0.5], [x, 3.96, FRONT - 0.24], '#17191b', [0.18, 0, 0]);
    });
    k.box([3.3, 0.05, 0.42], [x, 0.965, FRONT - 0.3], '#5b6266');
  });

  // Windows: sills and steel frames. The rooms behind are pictures.
  for (const h of WINDOWS) {
    const x = (h.left + h.right) / 2;
    k.with('concrete', () => k.box([1.75, 0.1, 0.26], [x, h.low - 0.05, FRONT - 0.03], STONE));
    if (!fine) continue;
    for (const s of [h.left + 0.03, h.right - 0.03]) k.box([0.06, 1.9, 0.06], [s, 2.7, FRONT + 0.17], '#2d3436');
    for (const y of [h.low + 0.03, 2.95, h.top - 0.03]) k.box([1.5, 0.05, 0.06], [x, y, FRONT + 0.17], '#2d3436');
  }

  // The small door, its step and its lamp.
  k.with('paint', () => {
    k.box([1, 2.15, 0.05], [8.85, 1.07, FRONT + 0.2], '#31504a');
    for (const y of [0.55, 1.55]) k.box([0.72, 0.7, 0.03], [8.85, y, FRONT + 0.17], '#294640');
  });
  k.box([0.04, 0.16, 0.06], [9.22, 1.05, FRONT + 0.14], '#a9a48c');
  k.with('concrete', () => k.box([1.3, 0.16, 0.5], [8.85, 0.08, FRONT - 0.25], STONE));
  for (const l of LAMPS_ON_WALL) wallLamp(k, l.at[0], l.at[1]);

  // Downpipes with a hopper on top, brackets and a shoe.
  for (const x of [-7.35, 4.75]) {
    k.bar([x, 0.12, FRONT - 0.12], [x, 4.75, FRONT - 0.12], 0.06, '#23292b', 6);
    k.box([0.3, 0.26, 0.24], [x, 4.86, FRONT - 0.13], '#23292b');
    k.bar([x, 0.14, FRONT - 0.12], [x, 0.04, FRONT - 0.32], 0.06, '#23292b', 6);
    if (fine) for (const y of [0.9, 2.3, 3.7]) k.box([0.22, 0.05, 0.16], [x, y, FRONT - 0.07], '#23292b');
  }
  // Slatted vents in a row under the roof, and a strip light over the open bay.
  if (solid) for (const x of [-5.4, -3.2, 3.2, 5.4]) {
    k.box([0.9, 0.5, 0.05], [x, 5.98, FRONT - 0.02], '#2b3032');
    for (let i = 0; i < 4; i++) k.box([0.86, 0.045, 0.07], [x, 5.81 + i * 0.115, FRONT - 0.05], '#7d8587', [0.5, 0, 0]);
  }
  k.box([1.5, 0.08, 0.16], [0, 3.92, FRONT - 0.12], '#3a4144');
  k.with('glow', () => k.box([1.36, 0.03, 0.08], [0, 3.865, FRONT - 0.12], open ? '#c89a52' : '#1a1e20'));
  if (!fine) return;

  // Pipes, boxes and sagging cables across the front.
  k.bar([-9.4, 4.32, FRONT - 0.04], [9.4, 4.32, FRONT - 0.04], 0.022, '#84898a', 5);
  k.bar([7.62, 4.32, FRONT - 0.04], [7.62, 1.55, FRONT - 0.04], 0.022, '#84898a', 5);
  k.box([0.42, 0.56, 0.18], [7.62, 1.35, FRONT - 0.09], '#7f8688');
  k.box([0.3, 0.3, 0.14], [-9.35, 4.2, FRONT - 0.08], '#a03527');
  k.rope([[-9.3, 4.36, FRONT - 0.06], [-7.8, 4.18, FRONT - 0.09], [-6.1, 4.34, FRONT - 0.06], [-4.5, 4.16, FRONT - 0.09], [-3, 4.3, FRONT - 0.06]], 0.013, DARK);
  k.rope([[-3, 4.3, FRONT - 0.06], [-1, 4.14, FRONT - 0.1], [1.2, 4.33, FRONT - 0.06], [3.2, 4.12, FRONT - 0.1], [5.4, 4.3, FRONT - 0.06], [7.6, 4.3, FRONT - 0.05]], 0.013, DARK);
  // A cooling unit on brackets, dripping on the wall.
  k.box([0.95, 0.72, 0.4], [-6.32, 5 - (solid ? 0 : 0.35), FRONT - 0.36], '#9aa09f');
  k.ring(0.26, 0.022, [-6.44, 5 - (solid ? 0 : 0.35), FRONT - 0.57], '#2b3032', [0, 0, 0], 4, 16);
  for (const a of [0, 0.79, 1.57, 2.36]) k.box([0.52, 0.03, 0.012], [-6.44, 5 - (solid ? 0 : 0.35), FRONT - 0.57], '#2b3032', [0, 0, a]);
  for (const x of [-6.64, -6]) k.beam([x, 4.6 - (solid ? 0 : 0.35), FRONT - 0.02], [x, 4.6 - (solid ? 0 : 0.35), FRONT - 0.55], 0.05, STEEL);
  // A ladder to the roof, inside safety hoops.
  k.ladder([-7.75, 0.6, FRONT - 0.2], [-7.75, 6.3, FRONT - 0.2], [1, 0, 0], 0.42, '#7d8587');
  for (let y = 2.5; y < 6.3; y += 0.75) k.ring(0.36, 0.014, [-7.75, y, FRONT - 0.22], '#7d8587', [Math.PI / 2, 0, 0], 4, 12, Math.PI * 2);
  // Pallets and drums against the wall.
  k.with('wood', () => {
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 5; j++) k.box([0.1, 0.02, 1], [2.55 + j * 0.23, 0.13 + i * 0.145, FRONT - 0.75], '#7a6448', [0, 0.04 * (i % 3), 0]);
      for (const z of [-0.42, 0, 0.42]) k.box([1.05, 0.1, 0.09], [3, 0.06 + i * 0.145, FRONT - 0.75 + z], '#685540', [0, 0.04 * (i % 3), 0]);
    }
  });
  for (const [x, z, c] of [[-2.6, -0.55, '#3c5a6b'], [-3.25, -0.5, '#7a3e24'], [-2.9, -1.1, '#3c5a6b']] as const) {
    k.turned([[0.001, 0.88], [0.27, 0.88], [0.285, 0.86], [0.285, 0.6], [0.3, 0.585], [0.285, 0.57], [0.285, 0.31], [0.3, 0.295], [0.285, 0.28], [0.285, 0]], [x, 0, FRONT + z], c, 14);
  }
}

/** Rooms behind the windows, and the few things painted or stuck on one warehouse. `luck` picks among them. Most have no `name`. */
export function warehousePictures(glass: Pictures, paint: Pictures, frame: Matrix4, style: Style, name: string | null, luck: number, open: boolean) {
  const rooms = ['office', 'dark', 'store', 'broken', 'boarded', 'cold', 'dark'] as const;
  WINDOWS.forEach((h, i) => {
    const room = rooms[(luck * 3 + i * 2) % rooms.length]!;
    const lit = { office: 1.5, store: 1.05, cold: 0.95 }[room as string] ?? 0.05;
    glass.put(room, 1.5, 1.9, northFace(frame, (h.left + h.right) / 2, 2.7, FRONT + 0.2), { age: lit });
  });
  if (open) glass.put('bay', 5.2, OPEN, northFace(frame, 0, OPEN / 2, FRONT + 1), { age: 1.25 });
  const solid = style === 'plaster';
  const tall = solid ? 1.36 : 0.98;
  const face = FRONT - 0.014;
  if (name) paint.put(name, tall * cellShape(name), tall, northFace(frame, solid ? 0 : 1.4, solid ? 5.42 : 4.68, face), { age: 0.42 + (luck % 3) * 0.12 });
  for (const [i, bay] of BAYS.entries()) {
    // Rust and soot that run down the doors.
    paint.put('streaks', 3.1, 1.5 + ((luck + i) % 3) * 0.4, northFace(frame, (bay.left + bay.right) / 2, 2.8, FRONT + 0.246), { age: 0.1 });
    for (const x of [bay.left + 0.05, bay.right - 0.05]) paint.put('hazard', 0.11, 1.1, northFace(frame, x, bay.low + 0.56, FRONT + 0.14), { age: 0.35 });
  }
  for (const [x, y, w, h] of [[-8.85, 0.85, 1.9, 1.7], [-3, 0.85, 1.9, 1.7], [3, 0.85, 1.9, 1.7]] as const) {
    if (solid) paint.put('streaks', w, h, northFace(frame, x, y, face - 0.002), { age: 0.05 });
  }
  // Long stains below the roof on both end walls.
  for (const s of [-1, 1]) {
    const end = frame.clone().multiply(new Matrix4().makeRotationY((-s * Math.PI) / 2));
    for (const x of [-3.6, 0.4, 3.9]) paint.put('streaks', 2.6, 2.2, northFace(end, x, 4, -10.014), { age: 0.15 });
  }
  for (const x of [-7.2, -1.6, 4.6]) paint.put('streaks', 2.4, 1.5, northFace(frame, x, solid ? 4.75 : 4.3, face - 0.003), { age: 0.2 });
  // One old film poster or market bill, on every third building.
  if (luck % 3 === 0) paint.put(luck % 2 ? 'fish' : 'dance', 0.5, 0.71, northFace(frame, 7.95, 1.78, face - 0.004, 0.02), { age: 0.3 });
  if (luck % 2) paint.put('tag', 2.1, 0.47, northFace(frame, -8.7, 1.2, face - 0.004), { age: 0.15 });
}

const { width: WIDE, height: HIGH, length: LONG } = CONTAINER;
const RIBS = 21;
const PITCH = (LONG - 0.24) / RIBS;
const FOLD = 0.036;
const FOLDS_AT = [0, 0.32, 0.5, 0.82] as const;

/** A 6 metre container with its doors to the north. The copy's colour is the paint, so parts here are grey. */
export function container(k: Kit, fine: boolean) {
  const [w, l] = [WIDE / 2, LONG / 2];
  const PAINT = '#c9c9c9';
  const side = '#bcbcbc';
  k.skin = 'paint';
  const turned = (yaw: number, work: () => void) => {
    k.frame = new Matrix4().makeRotationY(yaw);
    work();
    k.frame = null;
  };
  for (const s of [-1, 1]) {
    turned((-s * Math.PI) / 2, () => {
      if (fine) k.wall({ left: -l + 0.12, right: l - 0.12, low: 0.15, top: HIGH - 0.1, z: -w + 0.012, colour: side, folds: { pitch: PITCH, deep: FOLD } });
      else k.with('ribs', () => k.wall({ left: -l + 0.12, right: l - 0.12, low: 0.15, top: HIGH - 0.1, z: -w + 0.012, colour: side }));
      k.box([LONG - 0.3, 0.15, 0.06], [0, 0.085, -w + 0.035], PAINT);
      k.box([LONG - 0.3, 0.09, 0.07], [0, HIGH - 0.06, -w + 0.04], PAINT);
      // Slots for the forks of a lorry.
      if (fine) for (const x of [-1.05, 1.05]) k.with('dull', () => k.box([0.36, 0.1, 0.02], [x, 0.09, -w + 0.004], '#0b0c0d'));
    });
    for (const e of [-1, 1]) {
      k.box([0.15, HIGH - 0.2, 0.16], [s * (w - 0.075), HIGH / 2, e * (l - 0.08)], PAINT);
      // Steel corners with holes for the crane's locks.
      for (const y of fine ? [0.06, HIGH - 0.06] : [HIGH - 0.06]) {
        k.with('metal', () => k.box([0.165, 0.12, 0.18], [s * (w - 0.0825), y, e * (l - 0.09)], '#8d9294'));
        if (!fine) continue;
        k.with('dull', () => {
          k.box([0.008, 0.055, 0.09], [s * (w + 0.0005), y, e * (l - 0.09)], '#060707');
          k.box([0.075, 0.055, 0.008], [s * (w - 0.0825), y, e * (l + 0.0005)], '#060707');
        });
      }
    }
  }
  // The closed end, the roof and the floor.
  turned(Math.PI, () => {
    if (fine) k.wall({ left: -w + 0.12, right: w - 0.12, low: 0.15, top: HIGH - 0.1, z: -l + 0.03, colour: side, folds: { pitch: 0.275, deep: FOLD } });
    else k.with('ribs', () => k.wall({ left: -w + 0.12, right: w - 0.12, low: 0.15, top: HIGH - 0.1, z: -l + 0.03, colour: side }));
    for (const y of [0.085, HIGH - 0.06]) k.box([WIDE - 0.3, y < 1 ? 0.15 : 0.1, 0.06], [0, y, -l + 0.035], PAINT);
  });
  k.faces([[[-w + 0.06, HIGH - 0.03, -l + 0.08], [w - 0.06, HIGH - 0.03, -l + 0.08], [w - 0.06, HIGH - 0.03, l - 0.08], [-w + 0.06, HIGH - 0.03, l - 0.08]]], [0, 1, 0], '#a6a6a6');
  k.box([WIDE - 0.1, 0.05, LONG - 0.2], [0, 0.14, 0], '#33302a');

  // Two doors: panels, rubber seals, hinges, and four bars that lock them.
  const z = -l + 0.085;
  for (const y of [0.085, HIGH - 0.06]) k.box([WIDE - 0.3, y < 1 ? 0.15 : 0.11, 0.09], [0, y, -l + 0.05], PAINT);
  k.with('dull', () => k.box([WIDE - 0.3, HIGH - 0.26, 0.03], [0, HIGH / 2 + 0.02, z + 0.02], '#101112'));
  for (const s of [-1, 1]) {
    const mid = s * 0.527;
    k.box([1.015, HIGH - 0.32, 0.04], [mid, HIGH / 2 + 0.02, z], side);
    if (fine) for (const y of [0.52, 1.02, 1.52, 2.02]) k.box([0.93, 0.36, 0.014], [mid, y + 0.04, z - 0.024], '#adadad');
    if (fine) for (const y of [0.4, 0.98, 1.6, 2.2]) k.box([0.16, 0.09, 0.03], [s * (w - 0.16), y, z - 0.03], PAINT);
    for (const x of [0.24, 0.76]) {
      const at = s * x;
      k.with('metal', () => {
        k.bar([at, 0.1, z - 0.055], [at, HIGH - 0.07, z - 0.055], 0.017, '#a4aaac', fine ? 7 : 4);
        if (!fine) return;
        for (const y of [0.11, HIGH - 0.09]) k.box([0.1, 0.09, 0.05], [at, y, z - 0.05], '#8b9193');
        for (const y of [0.5, 1.3, 1.95]) k.box([0.085, 0.06, 0.05], [at, y, z - 0.045], '#8b9193');
        // Handle, lying flat in its catch.
        k.beam([at, 1.08, z - 0.075], [at - s * 0.4 * (x > 0.5 ? 1 : -1), 1.05, z - 0.075], 0.022, '#a4aaac', 0.034);
        k.box([0.07, 0.11, 0.05], [at - s * 0.36 * (x > 0.5 ? 1 : -1), 1.06, z - 0.05], '#8b9193');
      });
    }
  }
}

/** Rust, and on some a badge or a shipping line. On near containers the paint follows the folds of the steel. */
export function containerPictures(paint: Pictures, frame: Matrix4, luck: number, name: string | null, badge: string | null, fine: boolean) {
  const age = 0.3 + (luck % 4) * 0.13;
  for (const s of [-1, 1]) {
    const face = frame.clone().multiply(new Matrix4().makeRotationY((-s * Math.PI) / 2));
    const put = (picture: string, first: number, ribs: number, y: number, tall: number, worn = age) => {
      const w = ribs * PITCH;
      const left = -LONG / 2 + 0.12 + first * PITCH;
      const bend = (x: number, up: number) => {
        const i = Math.round((0.5 - x / w) * ribs * 4);
        const part = i % 4;
        return [w / 2 - (Math.floor(i / 4) + FOLDS_AT[part]!) * PITCH, up, part > 1 ? -FOLD : 0] as const;
      };
      paint.put(picture, w, tall, northFace(face, left + w / 2, y, -WIDE / 2 + (fine ? 0.006 : 0.002)), { age: worn, ...(fine ? { pieces: ribs * 4, bend } : {}) });
    };
    // First ribs are on the right, as seen by someone facing the wall.
    if (fine || luck % 2) for (const [first, ribs] of [[0, 8], [12, 9]] as const) put('streaks', first, ribs, 1.72, 1.45, 0.12);
    if (name) put(name, 3 + (luck % 3), 15, 1.42, (15 * PITCH) / cellShape(name));
    else if (badge) put(badge, 15, 4, 1.85, 4 * PITCH);
  }
  paint.put('streaks', 1.9, 1.3, northFace(frame, 0, 1.7, -LONG / 2 + 0.05), { age: 0.15 });
}
