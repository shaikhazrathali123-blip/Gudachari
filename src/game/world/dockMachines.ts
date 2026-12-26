import type { Kit, P } from './dockKit';

/** Quay cranes, street lamps and bollards, built round their own middle. */

const [OCHRE, OLD, STEEL, DARK] = ['#8f7444', '#7a5f38', '#7c8486', '#1a1e20'];

/** 34 metres high. The arm reaches out over the water to the north (-Z). */
export function crane(k: Kit) {
  k.skin = 'metal';
  // Rail wheels in bogies, and concrete under them.
  for (const x of [-6, 6]) {
    k.with('concrete', () => k.box([1.6, 0.34, 15], [x, -0.17, 0], '#7d7e7a'));
    k.box([0.14, 0.1, 15], [x, 0.04, 0], '#4a4038');
    for (const z of [-5, 5]) {
      k.box([0.8, 0.7, 3], [x, 1.05, z], OLD);
      for (const dz of [-1.05, -0.35, 0.35, 1.05]) k.bar([x - 0.2, 0.36, z + dz], [x + 0.2, 0.36, z + dz], 0.3, DARK, 9);
      // Tapered legs of plate with stiffeners.
      k.box([0.95, 21, 0.95], [x, 11.8, z], OCHRE);
      for (let y = 3; y < 21; y += 3) k.box([1.05, 0.12, 1.05], [x, y, z], OLD);
    }
    k.box([0.75, 1, 9.2], [x, 8, 0], OCHRE);
    k.bar([x, 8.4, 4.6], [x, 20.6, -4.6], 0.22, OCHRE, 6);
    k.bar([x, 8.4, -4.6], [x, 20.6, 4.6], 0.22, OCHRE, 6);
    k.box([0.95, 1.1, 12], [x, 22, 0], OCHRE);
    k.railing([[x, 22.55, -5.8], [x, 22.55, 5.8]], 1, 0.05, STEEL, 1.5);
  }
  for (const z of [-5, 5]) {
    k.box([12, 1, 0.8], [0, 21.5, z], OCHRE);
    k.railing([[-5.6, 22, z], [5.6, 22, z]], 1, 0.05, STEEL, 1.5);
  }
  // Stairs that climb one leg in flights.
  for (let i = 0; i < 6; i++) {
    const [a, b] = i % 2 ? [3.6, 0.6] : [0.6, 3.6];
    const y = 1.6 + i * 3.4;
    const x = 6.9;
    for (const s of [-0.35, 0.35]) k.beam([x + s, y, a], [x + s, y + 3.4, b], 0.08, STEEL, 0.2);
    for (let j = 1; j < 11; j++) {
      const [h, z] = [y + j * 0.31, a + ((b - a) * j) / 11];
      for (const up of [1, -1]) k.faces([[[x - 0.33, h, z - 0.12], [x + 0.33, h, z - 0.12], [x + 0.33, h, z + 0.12], [x - 0.33, h, z + 0.12]]], [0, up, 0], '#5b6163');
    }
    k.beam([x + 0.38, y + 1, a], [x + 0.38, y + 4.4, b], 0.045, STEEL);
    k.box([0.9, 0.06, 1.2], [x, y + 3.4, b + (i % 2 ? -0.5 : 0.5)], '#5b6163');
    k.railing([[x + 0.42, y + 3.4, b + (i % 2 ? -1.1 : 1.1)], [x + 0.42, y + 3.4, b]], 1, 0.045, STEEL);
  }

  // The arm: two lattice girders tied together, from z = 13 to z = -31.
  const [back, tip, low, high] = [13, -31, 22.8, 24.5];
  const bays = 20;
  for (const x of [-1.6, 1.6]) {
    for (const y of [low, high]) k.beam([x, y, back], [x, y, tip], y === low ? 0.34 : 0.26, OCHRE);
    for (let i = 0; i < bays; i++) {
      const z1 = back + ((tip - back) * i) / bays;
      const z2 = back + ((tip - back) * (i + 1)) / bays;
      k.beam([x, i % 2 ? low : high, z1], [x, i % 2 ? high : low, z2], 0.13, OCHRE);
      k.beam([x, low, z2], [x, high, z2], 0.1, OLD);
    }
  }
  for (let i = 0; i <= bays; i++) {
    const z = back + ((tip - back) * i) / bays;
    k.beam([-1.6, high, z], [1.6, high, z], 0.12, OLD);
    if (i < bays) k.beam([i % 2 ? -1.6 : 1.6, high, z], [i % 2 ? 1.6 : -1.6, high, z + (tip - back) / bays], 0.09, OLD);
  }
  // A walkway along the arm.
  k.box([0.7, 0.05, 40], [2.15, high - 0.5, -9], '#5b6163');
  k.railing([[2.48, high - 0.48, 11], [2.48, high - 0.48, -29]], 1, 0.045, STEEL, 2);

  // The mast: an A of tubes with a lattice between, ladder, wheels on top and tie bars down to the arm.
  const top: P = [0, 34, 3];
  for (const s of [-1, 1]) {
    k.bar([s * 3.2, 22, 3], [s * 0.5, top[1], 3], 0.27, OCHRE, 8);
    k.bar([s * 3, 22.3, -4.8], [s * 0.5, top[1] - 0.4, 2.8], 0.17, OCHRE, 6);
    for (const [z, y] of [[-29, 24.6], [-13, 24.6], [12, 24.6]] as const) k.bar([s * 0.6, top[1] - 0.2, 3], [s * 1.6, y, z], 0.07, '#8b9092', 5);
  }
  for (let i = 1; i < 6; i++) {
    const [w1, w2] = [3.2 - i * 0.45, 3.2 - (i + 1) * 0.45];
    k.beam([-w1, 22 + i * 2, 3], [w1, 22 + i * 2, 3], 0.13, OLD);
    k.beam([i % 2 ? -w1 : w1, 22 + i * 2, 3], [i % 2 ? w2 : -w2, 24 + i * 2, 3], 0.1, OLD);
  }
  k.ladder([1.5, 23, 3.3], [0.5, 33.6, 3.3], [1, 0, 0], 0.5, STEEL, 0.45);
  k.box([1.9, 0.08, 1.4], [0, 33.7, 3], '#5b6163');
  k.railing([[-0.9, 33.7, 2.3], [0.9, 33.7, 2.3], [0.9, 33.7, 3.7], [-0.9, 33.7, 3.7], [-0.9, 33.7, 2.3]], 0.9, 0.045, STEEL, 1);
  k.bar([-0.4, 34, 3], [0.4, 34, 3], 0.5, DARK, 14);
  k.with('glow', () => k.box([0.2, 0.24, 0.2], [0, 34.62, 3], '#ff2a14'));

  // Engine house at the back, with a door, vents and a flat roof.
  k.with('paint', () => {
    k.box([4, 2.9, 5.6], [0, 26.1, 9], '#aeb0a6');
    k.box([4.2, 0.14, 5.8], [0, 27.6, 9], '#5b6163');
    for (let i = 0; i < 7; i++) k.box([0.06, 0.08, 2.2], [2.02, 24.85 + i * 0.16, 9.6], '#4a5052');
  });
  k.box([1.2, 1.6, 2.6], [-2.6, 25.4, 9], '#4a5052');
  k.box([4.2, 1.5, 1.4], [0, 23.8, 12.4], '#6f716d');

  // The driver's cab hangs under the arm on a trolley. The windows are pictures.
  const z = -14;
  k.box([3.6, 0.35, 3], [0, low - 0.32, z], OLD);
  for (const x of [-1.5, 1.5]) for (const dz of [-1.1, 1.1]) k.bar([x - 0.12, low - 0.05, z + dz], [x + 0.12, low - 0.05, z + dz], 0.2, DARK, 10);
  k.with('paint', () => {
    k.box([1.7, 0.5, 2.1], [2.35, 20, z], '#a59a78');
    k.box([1.8, 0.12, 2.2], [2.35, 22.02, z], '#a59a78');
    for (const x of [1.54, 3.16]) for (const dz of [-1, 1]) k.box([0.1, 1.8, 0.1], [x, 21.1, z + dz], '#a59a78');
  });
  // Four ropes, the hook block and the frame that grips containers.
  for (const x of [-0.7, 0.7]) for (const dz of [-0.5, 0.5]) k.beam([x, low - 0.4, z + dz], [x, 13.4, z + dz * 0.8], 0.035, '#2b3032');
  k.box([1.8, 0.9, 1.1], [0, 13, z], OCHRE);
  for (const x of [-0.5, 0.5]) k.bar([x - 0.1, 13.45, z], [x + 0.1, 13.45, z], 0.36, DARK, 12);
  k.ring(0.32, 0.09, [0, 12.05, z], DARK, [0, 0, 0], 6, 12, 4.4);
  for (const s of [-1, 1]) {
    k.beam([s * 1.1, 10.7, z - 3], [s * 1.1, 10.7, z + 3], 0.22, OCHRE);
    k.beam([-1.2, 10.7, z + s * 2.95], [1.2, 10.7, z + s * 2.95], 0.22, OCHRE);
    for (const e of [-1, 1]) {
      k.beam([0, 11.8, z], [s * 1.1, 10.8, z + e * 2.9], 0.035, '#2b3032');
      k.box([0.18, 0.4, 0.18], [s * 1.12, 10.45, z + e * 2.95], DARK);
    }
  }
  // Floodlights under the arm.
  for (const dz of [-8, -22]) k.with('glow', () => k.box([0.7, 0.06, 0.3], [-1.6, low - 0.22, dz], '#cfdcea'));
}

/** 7 metres high, as wide at the foot as its collider. The light hangs 1.8 m out to the north. */
export function streetLamp(k: Kit) {
  k.skin = 'metal';
  const POST = '#56605f';
  k.turned([[0.13, 0], [0.13, 0.035], [0.105, 0.05], [0.105, 0.95], [0.085, 1.02], [0.066, 1.08], [0.052, 4], [0.045, 6.3], [0.001, 6.32]], [0, 0, 0], POST, 9);
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) k.box([0.03, 0.03, 0.03], [x * 0.083, 0.05, z * 0.083], '#8a5a3c');
  // Hatch for the fuse box, a band and the collar where the arm starts.
  k.box([0.1, 0.42, 0.02], [0, 0.55, 0.1], '#475150');
  k.box([0.02, 0.05, 0.012], [0.03, 0.55, 0.114], '#a3a8a5');
  k.turned([[0.075, 0], [0.075, 0.06]], [0, 2.35, 0], '#a3a8a5', 10);
  k.turned([[0.06, 0], [0.075, 0.03], [0.075, 0.16], [0.06, 0.19]], [0, 6.1, 0], POST, 10);
  // A curved arm and the lamp head.
  const arm: P[] = [[0, 6.25, 0], [0, 6.62, -0.07], [0, 6.86, -0.27], [0, 7, -0.6], [0, 7.05, -1], [0, 7.05, -1.5]];
  for (let i = 1; i < arm.length; i++) k.bar(arm[i - 1]!, arm[i]!, 0.034, POST, 6);
  k.box([0.17, 0.09, 0.34], [0, 7.05, -1.5], '#4a5453');
  k.box([0.29, 0.1, 0.62], [0, 7.05, -1.84], '#5f6968');
  k.box([0.19, 0.05, 0.46], [0, 7.12, -1.82], '#4a5453');
  k.with('glow', () => k.box([0.21, 0.035, 0.48], [0, 6.985, -1.82], '#ffd596'));
}

/** Cast iron, with a worn head where ropes have rubbed. */
export function bollard(k: Kit) {
  k.skin = 'metal';
  k.turned([[0.18, 0], [0.18, 0.035], [0.15, 0.055], [0.115, 0.1], [0.108, 0.3], [0.112, 0.48]], [0, 0, 0], '#33393b', 11);
  k.turned([[0.112, 0.48], [0.15, 0.53], [0.187, 0.57], [0.19, 0.64], [0.165, 0.69], [0.09, 0.725], [0.001, 0.735]], [0, 0, 0], '#8d7538', 12);
  k.turned([[0.114, 0], [0.118, 0.02], [0.118, 0.07], [0.114, 0.09]], [0, 0.16, 0], '#8f8c80', 11);
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * (Math.PI / 2);
    k.box([0.03, 0.025, 0.03], [Math.cos(a) * 0.155, 0.045, Math.sin(a) * 0.155], '#6d4128', [0, a, 0]);
  }
}
