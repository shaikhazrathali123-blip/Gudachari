import { BufferGeometry, Float32BufferAttribute, Matrix4, SphereGeometry } from 'three';
import type { Kit, P } from './dockKit';
import { type Pictures, cellShape } from './dockPictures';
import type { WallLamp } from './dockSurfaces';

/** The trawler Grey Pipit, 11 metres. Her waterline is at height 0 and her bow points north (-Z). */

const [HULL, TRIM, WHITE, DECK, STEEL, DARK, RUST, NET] = ['#2c5f72', '#c9c3ad', '#cfcdc0', '#6a604f', '#858c8d', '#16191a', '#6d3d22', '#2f6b5c'];
const LENGTH = 11;

/** Half the width of the hull at `t` (0 at the stern, 1 at the bow) and the height of its edge. */
function edge(t: number): { wide: number; high: number; z: number } {
  const wide = 1.76 * (1 - Math.max(0, (t - 0.42) / 0.58) ** 2.7) * (0.88 + 0.12 * Math.min(1, t * 5)) + 0.03;
  return { wide, high: 0.95 + 1.05 * Math.max(0, (t - 0.3) / 0.7) ** 1.8 + 0.12 * (1 - t) ** 3, z: LENGTH / 2 - LENGTH * t };
}

/** A point on the outside of the hull. `up` is 0 at the waterline and 1 at the edge. */
function side(t: number, up: number): P {
  const e = edge(t);
  const flare = up < 0 ? 0.93 + up * 0.5 : 0.93 + 0.07 * up ** 1.5;
  // The bow leans forward.
  const rake = Math.max(0, (t - 0.8) / 0.2) ** 2 * 0.5 * (up - 1);
  return [e.wide * flare, up * e.high, e.z - rake];
}

const deckAt = (t: number) => edge(t).high - 0.52;

function band(k: Kit, from: number, to: number, colour: string, out = 0, inside = false) {
  const [steps, rows] = [28, 2];
  for (const s of [-1, 1]) {
    const position: number[] = [];
    const place: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= steps; i++) for (let j = 0; j <= rows; j++) {
      const [x, y, z] = side(i / steps, from + ((to - from) * j) / rows);
      position.push(s * (x + out), y, z);
      place.push(z, y);
    }
    for (let i = 0; i < steps; i++) for (let j = 0; j < rows; j++) {
      const a = i * (rows + 1) + j;
      const b = a + rows + 1;
      if ((s > 0) !== inside) index.push(a, b, b + 1, a, b + 1, a + 1);
      else index.push(a, b + 1, b, a, a + 1, b + 1);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(position, 3));
    g.setAttribute('place', new Float32BufferAttribute(place, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    k.add(g, colour);
  }
}

const ball = (k: Kit, r: number, [x, y, z]: P, colour: string) => k.add(new SphereGeometry(r, 7, 5).translate(x, y, z), colour);

const HOUSE = { left: -0.95, right: 0.95, front: 0.45, back: 3, low: 0.45, top: 2.62 };
/** Windows of the wheelhouse: height of the lower and upper edge. */
const [SILL, HEAD] = [1.62, 2.3];

export const DECK_LAMPS: readonly WallLamp[] = [
  { at: [0, 2.95, 0.1], power: 1.9 },
  { at: [0, 3.5, 3.5], power: 1.5 },
];

export function trawler(k: Kit) {
  k.skin = 'metal';
  band(k, -0.55, 0.06, '#5e2a20');
  band(k, 0.06, 0.15, TRIM);
  band(k, 0.15, 0.78, HULL);
  band(k, 0.78, 1, WHITE);
  band(k, 0.35, 1, '#8f958f', -0.05, true);
  // Flat stern.
  const e = edge(0);
  k.faces([[[-e.wide, e.high, e.z], [e.wide, e.high, e.z], [e.wide * 0.93, 0, e.z], [-e.wide * 0.93, 0, e.z]]], [0, 0, 1], HULL);
  k.faces([[[-e.wide, e.high, e.z - 0.05], [e.wide, e.high, e.z - 0.05], [e.wide, 0.2, e.z - 0.05], [-e.wide, 0.2, e.z - 0.05]]], [0, 0, -1], '#8f958f');
  k.faces([[[-e.wide * 0.93, 0, e.z], [e.wide * 0.93, 0, e.z], [e.wide * 0.65, -0.5, e.z], [-e.wide * 0.65, -0.5, e.z]]], [0, 0, 1], '#5e2a20');
  k.box([e.wide * 2 + 0.1, 0.07, 0.16], [0, e.high + 0.02, e.z - 0.03], '#8a6a44');

  const steps = 22;
  for (const s of [-1, 1]) {
    for (let i = 0; i < steps; i++) {
      const [a, b] = [i / steps, (i + 1) / steps];
      const at = (t: number, up: number, out: number): P => {
        const [x, y, z] = side(t, up);
        return [s * (x + out), y, z];
      };
      // Wooden cap on the edge, then two rubbing strips.
      k.with('wood', () => k.beam(at(a, 1.02, -0.03), at(b, 1.02, -0.03), 0.17, '#8a6a44', 0.06));
      k.beam(at(a, 0.77, 0.03), at(b, 0.77, 0.03), 0.09, DARK, 0.1);
      if (i > 2 && i < 17) k.beam(at(a, 0.36, 0.02), at(b, 0.36, 0.02), 0.07, '#22464f', 0.07);
      // Ribs inside, and slots that let water off the deck.
      const [ix, iy, iz] = side(a, 1);
      if (i % 2 === 0 && i < 19) k.beam([s * (ix - 0.07), deckAt(a), iz], [s * (ix - 0.07), iy, iz], 0.06, '#7d837e');
      if (i % 5 === 3 && i < 17) k.with('dull', () => k.beam(at(a, 0.56, 0.004), at(b, 0.56, 0.004), 0.02, '#050606', 0.1));
    }
    // Old tyres hang along her sides.
    k.with('dull', () => {
      for (const t of [0.14, 0.34, 0.54, 0.7]) {
        const [x, , z] = side(t, 0.6);
        k.ring(0.27, 0.095, [s * (x + 0.11), 0.5, z], '#141618', [0, Math.PI / 2, 0], 6, 13);
        k.bar([s * (x + 0.08), 0.74, z], [s * (x + 0.02), edge(t).high + 0.05, z], 0.013, '#8d7c5c', 4);
      }
    });
    // Bow rail, mooring posts and the ring that the bow rope is tied to.
    const rail = [0.62, 0.7, 0.78, 0.86, 0.93, 0.985].map((t): P => {
      const [x, y, z] = side(t, 1);
      return [s * Math.max(0.03, x - 0.05), y + 0.02, z];
    });
    k.railing(rail, 0.62, 0.035, STEEL, 0.9);
    k.turned([[0.07, 0], [0.07, 0.62], [0.1, 0.64], [0.1, 0.7], [0.001, 0.72]], [s * 0.9, 0.53, 4.3], '#3a4144', 9);
    k.bar([s * 0.74, 0.98, 4.3], [s * 1.06, 0.98, 4.3], 0.03, '#3a4144', 6);
    k.box([0.12, 0.12, 0.14], [s * 0.86, 1.13, -4.3], '#3a4144');
  }

  // Deck of planks.
  k.with('wood', () => {
    const n = 16;
    const quads: [P, P, P, P][] = [];
    for (let i = 0; i < n; i++) {
      const [a, b] = [i / n, (i + 1) / n];
      const [wa, wb] = [edge(a).wide - 0.04, edge(b).wide - 0.04];
      quads.push([[-wa, deckAt(a), edge(a).z], [wa, deckAt(a), edge(a).z], [wb, deckAt(b), edge(b).z], [-wb, deckAt(b), edge(b).z]]);
    }
    k.faces(quads, [0, 1, 0], DECK);
    for (let i = -8; i <= 8; i++) k.beam([i * 0.19, deckAt(0.05) + 0.006, 5], [i * 0.19, deckAt(0.3) + 0.008, 2.2], 0.012, '#26211a');
    for (let i = -7; i <= 7; i++) k.beam([i * 0.19, deckAt(0.5) + 0.012, 0.3], [i * 0.19 * 0.92, deckAt(0.72) + 0.02, -2.4], 0.012, '#26211a');
  });

  // Wheelhouse. The gaps between the posts are filled by pictures of the room inside.
  const { left, right, front, back, low, top } = HOUSE;
  k.with('paint', () => {
    const mid = (front + back) / 2;
    k.box([right - left, SILL - low, back - front], [0, (SILL + low) / 2, mid], WHITE);
    k.box([right - left, top - HEAD, back - front], [0, (top + HEAD) / 2, mid], WHITE);
    k.box([1.7, HEAD - SILL, 0.05], [0, (HEAD + SILL) / 2, back - 0.03], WHITE);
    for (const x of [left + 0.04, right - 0.04]) for (const z of [front + 0.04, 1.3, 2.15, back - 0.04]) k.box([0.08, HEAD - SILL, 0.09], [x, (HEAD + SILL) / 2, z], WHITE);
    for (const x of [-0.32, 0.32]) k.box([0.07, HEAD - SILL, 0.08], [x, (HEAD + SILL) / 2, front + 0.04], WHITE);
    k.box([right - left + 0.36, 0.09, back - front + 0.5], [0, top + 0.04, mid - 0.06], '#2c5f72');
    k.box([right - left + 0.42, 0.05, back - front + 0.56], [0, top + 0.02, mid - 0.06], TRIM);
    k.box([right - left + 0.02, 0.1, back - front + 0.02], [0, low + 0.3, mid], '#2c5f72');
    // Door at the back, a little below the lamp.
    k.box([0.68, 1.75, 0.04], [0.42, low + 0.9, back + 0.01], '#2c5f72');
    // Hatch over the fish hold.
    k.box([1.35, 0.3, 1.2], [0, deckAt(0.56) + 0.14, -1.05], '#8f958f');
    k.box([1.45, 0.06, 1.3], [0, deckAt(0.56) + 0.31, -1.05], '#2c5f72');
  });
  k.beam([0.12, 1.4, back + 0.05], [0.12, 1.6, back + 0.05], 0.025, STEEL);
  k.ring(0.13, 0.02, [0.42, 1.85, back + 0.035], '#a59a6c', [0, 0, 0], 5, 12);
  for (const x of [left - 0.03, right + 0.03]) k.beam([x, 1.5, front + 0.1], [x, 1.5, back - 0.1], 0.03, STEEL);

  // On the roof: radar, search light, raft, horn, life ring and aerials.
  const roof = top + 0.09;
  k.turned([[0.16, 0], [0.12, 0.3], [0.17, 0.36], [0.17, 0.46], [0.001, 0.5]], [-0.45, roof, 1.1], WHITE, 10);
  k.box([1.05, 0.11, 0.14], [-0.45, roof + 0.56, 1.1], WHITE, [0, 0.5, 0]);
  k.turned([[0.001, 0], [0.14, 0.02], [0.17, 0.1], [0.17, 0.22], [0.001, 0.24]], [0.5, roof + 0.08, 0.7], STEEL, 10);
  k.bar([0.5, roof, 0.7], [0.5, roof + 0.1, 0.7], 0.03, STEEL, 6);
  k.with('paint', () => {
    k.bar([0.35, roof + 0.24, 2.05], [0.35, roof + 0.24, 2.85], 0.23, WHITE, 12);
    for (const z of [2.2, 2.7]) k.ring(0.235, 0.016, [0.35, roof + 0.24, z], DARK, [0, 0, 0], 4, 14);
  });
  k.box([0.3, 0.06, 0.9], [0.35, roof + 0.03, 2.45], STEEL);
  k.ring(0.25, 0.06, [-0.55, roof + 0.07, 2.5], '#c2512c', [Math.PI / 2, 0, 0], 7, 16);
  for (const a of [0.4, 1.97, 3.54, 5.11]) k.box([0.13, 0.13, 0.13], [-0.55 + Math.cos(a) * 0.25, roof + 0.07, 2.5 + Math.sin(a) * 0.25], WHITE, [0, -a, 0]);
  for (const [x, z, h] of [[-0.85, 2.8, 2.6], [0.88, 1.5, 2.1], [-0.88, 0.55, 1.6]] as const) k.beam([x, roof, z], [x, roof + h, z], 0.016, '#c9ccc6');
  k.bar([0.8, 1.9, back + 0.14], [0.8, roof + 0.9, back + 0.14], 0.07, RUST, 7);
  k.bar([0.8, roof + 0.9, back + 0.14], [0.8, roof + 1.04, back + 0.26], 0.07, DARK, 7);

  // Mast with crossbar, lamps, boom and rigging. Its light is 6.25 m above the water.
  const mast: P = [0, 6.4, 2.2];
  k.bar([0, top, 2.2], mast, 0.055, '#94794a', 8);
  k.beam([-0.55, 5.3, 2.2], [0.55, 5.3, 2.2], 0.05, '#94794a');
  for (const [x, y, c] of [[-0.5, 5.18, '#8d2016'], [0.5, 5.18, '#14663a']] as const) k.with('glow', () => k.box([0.08, 0.12, 0.08], [x, y, 2.2], c));
  k.with('glow', () => k.turned([[0.05, 0], [0.065, 0.05], [0.065, 0.14], [0.04, 0.19]], [0, 6.16, 2.2], '#ffe2a8', 8));
  k.bar([0, 3.1, 2.1], [0, 4.7, -2.3], 0.045, '#94794a', 7);
  for (const to of [[0, 2.35, -5.25], [-1.6, 1.02, -0.4], [1.6, 1.02, -0.4], [-1.55, 1.05, 4.2], [1.55, 1.05, 4.2], [0, 4.7, -2.3]] as const) k.beam(mast, to, 0.014, '#5b6264');
  k.beam([0, 4.7, -2.3], [0, 1.55, -1.1], 0.016, '#8d7c5c');
  k.box([0.12, 0.2, 0.09], [0, 4.5, -2.25], DARK);
  // Deck lamps.
  for (const l of DECK_LAMPS) {
    k.box([0.26, 0.09, 0.14], [l.at[0], l.at[1] + 0.07, l.at[2] + 0.1], DARK);
    k.with('glow', () => k.box([0.22, 0.05, 0.1], [l.at[0], l.at[1] + 0.02, l.at[2] + 0.08], '#ffd79a'));
  }
  k.beam([0, top + 0.1, 0.3], [0, 2.98, 0.22], 0.04, STEEL);

  // Winch in front of the wheelhouse, wound with wire.
  const winch = deckAt(0.48) + 0.34;
  for (const x of [-0.78, -0.02, 0.74]) k.box([0.07, 0.68, 0.5], [x, winch - 0.02, 0], '#3f5a4a');
  k.bar([-0.95, winch, 0], [0.9, winch, 0], 0.045, STEEL, 7);
  for (const [a, b] of [[-0.7, -0.1], [0.06, 0.66]] as const) {
    k.bar([a, winch, 0], [b, winch, 0], 0.17, RUST, 12);
    for (let x = a + 0.05; x < b; x += 0.075) k.ring(0.175, 0.034, [x, winch, 0], '#5a5f5e', [0, Math.PI / 2, 0], 4, 12);
    for (const x of [a, b]) k.bar([x - 0.015, winch, 0], [x + 0.015, winch, 0], 0.29, '#3f5a4a', 14);
  }

  // The frame at the stern: two legs, a crossbar, blocks and heavy trawl boards.
  for (const s of [-1, 1]) {
    k.bar([s * 1.25, 0.5, 4.85], [s * 1.05, 3.55, 4.55], 0.08, '#94794a', 8);
    k.bar([s * 1.2, 0.5, 3.75], [s * 1.07, 2.9, 4.5], 0.05, '#94794a', 6);
    k.turned([[0.09, 0], [0.11, 0.05], [0.11, 0.09], [0.09, 0.14]], [s * 0.72, 3.2, 4.55], DARK, 9);
    k.beam([s * 0.72, 3.3, 4.55], [s * 0.4, winch + 0.15, 0.1], 0.015, '#5a5f5e');
    k.with('wood', () => k.box([0.09, 0.95, 1.25], [s * 1.62, 1.35, 4.35], '#5e4a35', [0, 0, s * 0.1]));
    for (const y of [1, 1.7]) k.box([0.11, 0.08, 1.27], [s * (1.62 - (y - 1.35) * 0.1), y, 4.35], RUST);
  }
  k.bar([-1.05, 3.5, 4.55], [1.05, 3.5, 4.55], 0.085, '#94794a', 8);
  k.beam([0, 3.6, 3.62], [0, 3.55, 4.5], 0.05, STEEL);

  // Net drum with the net rolled on it, cork line and orange floats.
  const drum: P = [0, 1.18, 3.95];
  k.bar([-0.85, drum[1], drum[2]], [0.85, drum[1], drum[2]], 0.05, STEEL, 7);
  k.with('dull', () => {
    k.bar([-0.72, drum[1], drum[2]], [0.72, drum[1], drum[2]], 0.4, NET, 14);
    for (let i = 0; i < 13; i++) k.ring(0.38 + (i % 3) * 0.018, 0.05, [-0.66 + i * 0.11, drum[1], drum[2]], ['#2f6b5c', '#275a4e', '#3b7a66'][i % 3]!, [0, Math.PI / 2, 0.05 * ((i % 4) - 1.5)], 4, 12);
  });
  for (const x of [-0.8, 0.8]) {
    k.bar([x - 0.02, drum[1], drum[2]], [x + 0.02, drum[1], drum[2]], 0.52, '#3f5a4a', 16);
    k.box([0.1, 0.75, 0.3], [x, 0.83, drum[2]], '#3f5a4a');
  }
  k.with('dull', () => {
    for (let i = 0; i < 11; i++) ball(k, 0.085, [-0.62 + i * 0.125, drum[1] + 0.42 + (i % 2) * 0.03, drum[2] - 0.1 + (i % 3) * 0.09], i % 4 === 2 ? '#c9b23a' : '#c4551f');
    // A heap of loose net and rope on the fore deck, with floats in it.
    const y = deckAt(0.74);
    k.add(new SphereGeometry(0.55, 14, 8).scale(1.1, 0.5, 0.85).translate(0.25, y + 0.05, -2.75), '#2b5f55');
    k.add(new SphereGeometry(0.4, 12, 7).scale(1, 0.55, 1).translate(-0.35, y + 0.05, -2.55), '#37584c');
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7;
      k.ring(0.24 + (i % 3) * 0.07, 0.018, [0.2 + Math.cos(a) * 0.2, y + 0.2 + (i % 3) * 0.03, -2.72 + Math.sin(a) * 0.16], ['#8d7c5c', '#3f7f6d', '#224a42'][i % 3]!, [Math.PI / 2 + 0.3 * Math.sin(a), 0, 0.25 * Math.cos(a)], 4, 14);
    }
    for (const [x, h, z] of [[0.62, 0.22, -2.55], [0.1, 0.33, -2.95], [-0.42, 0.26, -2.7], [0.42, 0.34, -2.9]] as const) ball(k, 0.085, [x, y + h, z], '#c4551f');
    for (let i = 0; i < 4; i++) k.ring(0.24 - i * 0.012, 0.024, [-1.02, deckAt(0.4) + 0.03 + i * 0.045, 0.2], '#8d7c5c', [Math.PI / 2, 0, 0], 5, 16);
  });

  // Fish boxes, a basket and a shovel.
  k.with('paint', () => {
    for (const [x, y, z, c, turn] of [[-0.95, 0, -1.4, '#a8472c', 0.1], [-0.95, 0.27, -1.42, '#3f6f86', 0.02], [-0.97, 0, -0.75, '#3f6f86', -0.06], [1, 0, -1.2, '#c4c3b6', 0.12]] as const) {
      const base = deckAt(0.6) + y;
      k.box([0.5, 0.03, 0.62], [x, base + 0.03, z], c, [0, turn, 0]);
      for (const s of [-1, 1]) {
        k.box([0.03, 0.23, 0.62], [x + s * 0.235, base + 0.13, z], c, [0, turn, 0]);
        k.box([0.5, 0.23, 0.03], [x, base + 0.13, z + s * 0.295], c, [0, turn, 0]);
      }
      if (y || x > 0 || z > -1) k.with('dull', () => k.box([0.44, 0.04, 0.56], [x, base + 0.19, z], '#9aa6a8', [0, turn, 0]));
    }
  });
  // Anchor on the bow roller, with its chain.
  k.box([0.2, 0.12, 0.7], [0, edge(1).high + 0.02, -5.1], '#4a5052');
  k.bar([0, edge(1).high + 0.12, -4.7], [0, edge(1).high - 0.1, -5.62], 0.035, '#3b4042', 6);
  for (const s of [-1, 1]) k.bar([0, edge(1).high - 0.1, -5.62], [s * 0.26, edge(1).high + 0.03, -5.5], 0.035, '#3b4042', 6);
  k.beam([0, edge(0.95).high - 0.25, -3.9], [0, edge(1).high + 0.1, -4.75], 0.05, '#4a4038');
  k.turned([[0.16, 0], [0.13, 0.08], [0.13, 0.3], [0.2, 0.34], [0.2, 0.4], [0.001, 0.42]], [0, deckAt(0.86), -3.85], '#3f5a4a', 10);
}

export function trawlerPictures(glass: Pictures, paint: Pictures, frame: Matrix4) {
  const at = (yaw: number, x: number, y: number, z: number) => frame.clone().multiply(new Matrix4().makeRotationY(yaw).setPosition(x, y, z));
  const { left, right, front, back } = HOUSE;
  const mid = (SILL + HEAD) / 2;
  const tall = HEAD - SILL;
  glass.put('helm', right - left - 0.1, tall, at(Math.PI, 0, mid, front + 0.06), { age: 1.2 });
  for (const [x, yaw] of [[left + 0.03, -Math.PI / 2], [right - 0.03, Math.PI / 2]] as const) glass.put('helm', back - front - 0.12, tall, at(yaw, x, mid, (front + back) / 2), { age: 1.05 });
  // Her name follows the curve of the bow on both sides, with her number behind it.
  for (const s of [-1, 1]) {
    for (const [name, from, to, high, up] of [['boat', 0.95, 0.76, 0.27, 0.885], ['boatnumber', 0.72, 0.585, 0.34, 0.57]] as const) {
      const w = high * cellShape(name);
      const bend = (x: number, y: number) => {
        // From left to right as seen from outside.
        const part = x / w + 0.5;
        const t = s < 0 ? to + (from - to) * (1 - part) : to + (from - to) * part;
        const [px, py, pz] = side(t, up + y / edge(t).high);
        return [s * (px + 0.012), py, pz] as const;
      };
      paint.put(name, w, high, frame, { age: 0.14, tint: name === 'boat' ? '#2b3a40' : '#ffffff', pieces: 14, bend });
    }
  }
  paint.put('port', 1.5, 1.5 / cellShape('port'), at(0, 0, 0.62, LENGTH / 2 + 0.012), { age: 0.12 });
  paint.put('streaks', 2.8, 0.7, at(0, 0, 0.5, LENGTH / 2 + 0.008), { age: 0 });
}
