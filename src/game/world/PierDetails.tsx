'use client';

import { useEffect, useMemo } from 'react';
import { type BufferGeometry, BoxGeometry, CylinderGeometry, PlaneGeometry, TorusGeometry } from 'three';
import { Parts } from './parts';
import { BENCH, BIN, BOAT, CLUTTER, CRATES, FISH_BOXES, GENERATOR, LOBSTER_POTS, PIER, WATER_LEVEL, WORK_LIGHT } from './pier9';
import { weathered } from './weathered';

type P = readonly [number, number, number];
const ROPE = '#8d7c5c';

/** Rope lying in a flat coil. */
function coil(p: Parts, x: number, z: number, wide: number, layers: number, colour = ROPE) {
  for (let layer = 0; layer < layers; layer++) {
    for (let r = wide - layer * 0.03; r > wide * 0.45; r -= 0.052) p.ring(r, 0.024, [x + layer * 0.012, 0.026 + layer * 0.046, z], colour, [Math.PI / 2, 0, 0], 4, 18);
  }
}

function lobsterPot(p: Parts, x: number, y: number, z: number, turn: number) {
  const to = (a: number, b: number, c: number): P => [x + a * Math.cos(turn) + c * Math.sin(turn), y + b, z - a * Math.sin(turn) + c * Math.cos(turn)];
  for (let i = 0; i < 4; i++) p.box([0.44, 0.02, 0.05], to(0, 0.012, -0.3 + i * 0.2), '#6f5a40', [0, turn, 0]);
  for (const c of [-0.32, 0, 0.32]) p.ring(0.21, 0.013, to(0, 0.03, c), '#7a6548', [0, turn, 0], 6, 14, Math.PI);
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * Math.PI;
    p.bar(to(Math.cos(a) * 0.21, 0.03 + Math.sin(a) * 0.21, -0.33), to(Math.cos(a) * 0.21, 0.03 + Math.sin(a) * 0.21, 0.33), 0.008, '#7a6548', 5);
  }
  // Netting, as thin crossing cords.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI;
    const b = ((i + 1.6) / 12) * Math.PI;
    for (const s of [-1, 1]) p.bar(to(Math.cos(a) * 0.206, 0.03 + Math.sin(a) * 0.206, -0.32 * s), to(Math.cos(b) * 0.206, 0.03 + Math.sin(b) * 0.206, 0.32 * s), 0.003, '#2f5a52', 3);
  }
}

function lifebuoy(p: Parts, x: number, z: number, turn: number) {
  const out = [Math.sin(turn) * 0.07, Math.cos(turn) * 0.07] as const;
  p.box([0.62, 0.86, 0.03], [x, 1.02, z], '#c9c9c0', [0, turn, 0]);
  for (let i = 0; i < 8; i++) p.ring(0.25, 0.05, [x + out[0], 1.02, z + out[1]], i % 2 ? '#d8d6cc' : '#b3321f', [0, turn, (i * Math.PI) / 4], 8, 4, Math.PI / 4);
  p.ring(0.31, 0.008, [x + out[0], 1.02, z + out[1]], '#d8cfae', [0, turn, 0], 5, 28);
}

/** One pile of working clutter, built round its own middle and then turned into place. */
function clutter(wood: Parts, things: Parts, { kind, x, z, yaw }: (typeof CLUTTER)[number]) {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const at = (a: number, b: number, d: number): P => [x + a * c + d * s, b, z - a * s + d * c];
  const box = (into: Parts, size: P, a: number, b: number, d: number, colour: string, turn = 0) => into.box(size, at(a, b, d), colour, [0, yaw + turn, 0]);
  const drum = (a: number, d: number, colour: string) => {
    const [dx, , dz] = at(a, 0, d);
    things.add(new CylinderGeometry(0.285, 0.285, 0.88, 18).translate(dx, 0.44, dz), colour);
    for (const y of [0.02, 0.3, 0.59, 0.87]) things.ring(0.287, 0.013, [dx, y, dz], colour, [Math.PI / 2, 0, 0], 5, 18);
    things.add(new CylinderGeometry(0.035, 0.035, 0.02, 8).translate(dx + 0.17, 0.89, dz), '#8d9294');
  };
  if (kind === 'pallets') {
    for (let i = 0; i < 8; i++) {
      const turn = Math.sin(i * 7 + x) * 0.05;
      for (let j = 0; j < 6; j++) box(wood, [0.13, 0.02, 1.1], -0.48 + j * 0.19, 0.13 + i * 0.15, 0, j % 2 ? '#7a6448' : '#87704f', turn);
      for (const d of [-0.46, 0, 0.46]) box(wood, [1.1, 0.1, 0.09], 0, 0.06 + i * 0.15, d, '#685540', turn);
    }
  } else if (kind === 'drums') {
    drum(-0.32, -0.28, '#2f5a70');
    drum(0.32, -0.3, '#8a4526');
    drum(0.02, 0.3, '#2f5a70');
  } else if (kind === 'reel') {
    // A cable drum on its side edge: two wooden wheels with black cable between them.
    for (const d of [-0.42, 0.42]) {
      const [rx, , rz] = at(0, 0, d);
      wood.add(new CylinderGeometry(0.72, 0.72, 0.06, 26).rotateX(Math.PI / 2).rotateY(yaw).translate(rx, 0.73, rz), '#7d6a4c');
      wood.ring(0.66, 0.03, [rx, 0.73, rz], '#5e4d37', [0, yaw, 0], 4, 26);
      things.add(new CylinderGeometry(0.07, 0.07, 0.09, 10).rotateX(Math.PI / 2).rotateY(yaw).translate(rx, 0.73, rz), '#3a4144');
    }
    for (let i = 0; i < 11; i++) {
      const [rx, , rz] = at(0, 0, -0.36 + i * 0.072);
      things.ring(0.5 + (i % 2) * 0.012, 0.038, [rx, 0.73, rz], '#16191b', [0, yaw, 0], 6, 24);
    }
  } else if (kind === 'pipes') {
    for (const [a, y] of [[-0.36, 0.17], [0, 0.17], [0.36, 0.17], [-0.18, 0.47], [0.18, 0.47]] as const) {
      things.bar(at(a, y, -2), at(a, y, 2), 0.165, y > 0.3 ? '#7b8286' : '#6d4a34', 12);
      for (const e of [-2.003, 2.003]) things.bar(at(a, y, e - 0.002), at(a, y, e + 0.002), 0.135, '#090a0b', 12);
    }
    for (const d of [-1.2, 1.2]) {
      box(wood, [1.15, 0.09, 0.1], 0, 0.0, d, '#685540');
      for (const e of [-0.56, 0.56]) things.bar(at(e, 0, d), at(e, 0.6, d), 0.025, '#3a4144', 6);
    }
  } else if (kind === 'cones') {
    for (const a of [-0.5, 0, 0.5]) {
      const [cx, , cz] = at(a, 0, 0);
      box(things, [0.34, 0.035, 0.34], a, 0.018, 0, '#1b1d1f', a);
      things.add(new CylinderGeometry(0.025, 0.13, 0.5, 14).translate(cx, 0.28, cz), '#c4501c');
      things.add(new CylinderGeometry(0.065, 0.09, 0.12, 14).translate(cx, 0.33, cz), '#dcdcd4');
    }
  } else {
    // Goods under a blue sheet that hangs in folds and is tied down.
    const [w, h, d] = [1.1, 1.25, 0.75];
    const sheet = new PlaneGeometry(2, 2, 44, 34).rotateX(-Math.PI / 2);
    const p = sheet.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [u, v] = [p.getX(i) * 2.05, p.getZ(i) * 2.2];
      const over = Math.max(Math.abs(u) - 1, Math.abs(v) - 1, 0);
      const fold = Math.sin(u * 9 + v * 2) * 0.03 + Math.sin(v * 11 + u) * 0.03;
      const out = Math.min(1, over * 3) * (0.05 + fold);
      const y = Math.max(0.03, h - over * 1.22 + (over ? 0 : Math.sin(u * 3.1) * Math.cos(v * 2.7) * 0.07));
      p.setXYZ(i, Math.max(-1, Math.min(1, u)) * w * (1 + out), y, Math.max(-1, Math.min(1, v)) * d * (1 + out));
    }
    sheet.computeVertexNormals();
    things.add(sheet.rotateY(yaw).translate(x, 0, z), '#2a5a86');
    for (const e of [-0.5, 0.5]) things.rope([at(e * w * 1.2, 0.05, -d * 1.12), at(e * w * 1.2, h + 0.03, -d * 0.98), at(e * w * 1.2, h + 0.09, 0), at(e * w * 1.2, h + 0.03, d * 0.98), at(e * w * 1.2, 0.05, d * 1.12)], 0.012, ROPE);
  }
}

function harbour(): { wood: BufferGeometry; things: BufferGeometry } {
  const wood = new Parts();
  const things = new Parts();
  const side = PIER.halfWidth;

  // Heavy timber along both edges of the pier, with bolts, and cross-braces between the piles.
  for (const s of [-1, 1]) {
    for (let z = -0.1; z > PIER.north + 1; z -= 6.15) wood.box([0.24, 0.2, 6.1], [s * (side - 0.19), 0.1, z - 3.05], '#54483a');
    for (let z = -2; z - 5 > PIER.north; z -= 5) {
      wood.bar([s * 6.2, -0.7, z], [s * 6.2, -2.5, z - 5], 0.085, '#2f2820', 6);
      wood.bar([s * 6.2, -2.5, z], [s * 6.2, -0.7, z - 5], 0.085, '#2f2820', 6);
    }
    // Old tyres where boats come alongside.
    for (let z = -6; z > PIER.north; z -= 9) things.ring(0.3, 0.11, [s * (side + 0.12), -0.62, z], '#17191a', [0, Math.PI / 2, 0], 6, 12);
  }
  for (let x = -29; x < 31; x += 6.5) if (Math.abs(x) > 8) things.ring(0.34, 0.12, [x, -0.75, -0.1], '#17191a', [0, 0, 0], 6, 12);
  wood.box([13.6, 0.2, 0.24], [0, 0.1, PIER.north + 0.19], '#54483a');

  // The trawler is tied to two bollards.
  for (const [from, end] of [[-20, -4.3], [-10, 4.3]] as const) {
    const deck = WATER_LEVEL + 1.15;
    things.ring(0.15, 0.024, [from, 0.42, 0.8], ROPE, [Math.PI / 2, 0, 0], 6, 18);
    things.rope([[from, 0.42, 0.65], [from + Math.sign(end) * -0.2, 0.33, 0.1], [(from + BOAT.x + end) / 2, -0.75, -0.9], [BOAT.x + end, deck, BOAT.z + 0.9]], 0.024, ROPE);
  }
  coil(things, -10.9, 1.15, 0.36, 3);
  coil(things, 24.8, 1.3, 0.34, 2, '#3f6a66');
  coil(things, -6.25, -11.6, 0.33, 3);
  coil(things, 6.2, -25.4, 0.3, 2);

  lifebuoy(things, -side + 0.1, -18.5, Math.PI / 2);
  lifebuoy(things, side - 0.1, -31, -Math.PI / 2);
  lifebuoy(things, -side + 0.1, -52, Math.PI / 2);
  lifebuoy(things, 9, 0.12, 0);

  // Fish boxes: open plastic trays in stacks.
  FISH_BOXES.forEach((b, n) => {
    for (let i = 0; i < b.high; i++) {
      const [y, turn] = [i * 0.24, b.yaw + Math.sin(i * 5 + n) * 0.06];
      const colour = ['#2f5f7c', '#b9bcb6', '#a5552a'][(i + n) % 3]!;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      things.box([0.78, 0.03, 0.48], [b.x, y + 0.025, b.z], colour, [0, turn, 0]);
      for (const d of [-0.235, 0.235]) things.box([0.78, 0.22, 0.02], [b.x + s * d, y + 0.12, b.z + c * d], colour, [0, turn, 0]);
      for (const d of [-0.38, 0.38]) things.box([0.02, 0.22, 0.48], [b.x + c * d, y + 0.12, b.z - s * d], colour, [0, turn, 0]);
      for (const d of [-0.247, 0.247]) things.box([0.82, 0.025, 0.03], [b.x + s * d, y + 0.225, b.z + c * d], colour, [0, turn, 0]);
    }
  });
  for (const pot of LOBSTER_POTS) lobsterPot(things, pot.x, pot.y, pot.z, pot.yaw);

  // Wooden crates on a pallet.
  for (const c of CRATES) {
    const at = (a: number, b: number, d: number): P => [c.x + a * Math.cos(c.yaw) + d * Math.sin(c.yaw), c.y + b, c.z - a * Math.sin(c.yaw) + d * Math.cos(c.yaw)];
    const half = c.size / 2;
    wood.box([c.size - 0.05, c.size - 0.05, c.size - 0.05], at(0, half, 0), '#3b3023', [0, c.yaw, 0]);
    for (let i = 0; i < 4; i++) {
      const y = (i + 0.5) * (c.size / 4);
      for (const s of [-1, 1]) {
        wood.box([c.size, c.size / 4 - 0.018, 0.022], at(0, y, s * (half - 0.011)), '#7d6a4c', [0, c.yaw, 0]);
        wood.box([0.022, c.size / 4 - 0.018, c.size - 0.05], at(s * (half - 0.011), y, 0), '#75634a', [0, c.yaw, 0]);
      }
      wood.box([c.size, 0.022, c.size / 4 - 0.018], at(0, c.size + 0.005, -half + y), '#7d6a4c', [0, c.yaw, 0]);
    }
    for (const a of [-1, 1]) for (const d of [-1, 1]) wood.box([0.075, c.size, 0.075], at(a * (half - 0.03), half, d * (half - 0.03)), '#64533a', [0, c.yaw, 0]);
  }

  // A bench that looks along the pier, and a bin.
  for (const d of [-0.16, 0, 0.16]) wood.box([0.13, 0.04, 1.7], [BENCH.x + d, 0.45, BENCH.z], '#6e5a41');
  for (const y of [0.62, 0.8]) wood.box([0.035, 0.13, 1.7], [BENCH.x - 0.27, y, BENCH.z], '#6e5a41', [0, 0, 0.16]);
  for (const d of [-0.68, 0.68]) {
    things.box([0.44, 0.045, 0.06], [BENCH.x, 0.41, BENCH.z + d], '#2b3033');
    things.bar([BENCH.x + 0.19, 0, BENCH.z + d], [BENCH.x + 0.17, 0.41, BENCH.z + d], 0.024, '#2b3033');
    things.bar([BENCH.x - 0.17, 0, BENCH.z + d], [BENCH.x - 0.3, 0.88, BENCH.z + d], 0.024, '#2b3033');
  }
  things.add(new CylinderGeometry(0.23, 0.19, 0.78, 18).translate(BIN.x, 0.42, BIN.z), '#2c4a3c');
  things.ring(0.23, 0.02, [BIN.x, 0.81, BIN.z], '#1f3329', [Math.PI / 2, 0, 0], 8, 20);
  things.add(new CylinderGeometry(0.2, 0.2, 0.015, 18).translate(BIN.x, 0.815, BIN.z), '#0c0e0f');

  // The police generator, its cable to the work light, and an open case of tools.
  const g = GENERATOR;
  things.box([0.42, 0.3, 0.62], [g.x, 0.27, g.z], '#a8791c');
  things.box([0.3, 0.09, 0.4], [g.x, 0.46, g.z], '#2a2d2f');
  things.box([0.012, 0.18, 0.3], [g.x + 0.216, 0.28, g.z], '#1b1d1f');
  for (const a of [-0.24, 0.24]) {
    for (const d of [-0.34, 0.34]) things.bar([g.x + a, 0.03, g.z + d], [g.x + a, 0.56, g.z + d], 0.016, '#24282a');
    for (const y of [0.05, 0.56]) things.bar([g.x + a, y, g.z - 0.34], [g.x + a, y, g.z + 0.34], 0.016, '#24282a');
  }
  for (const d of [-0.34, 0.34]) things.bar([g.x - 0.24, 0.56, g.z + d], [g.x + 0.24, 0.56, g.z + d], 0.016, '#24282a');
  things.rope([[g.x + 0.22, 0.2, g.z + 0.1], [g.x + 0.42, 0.02, g.z + 0.2], [g.x + 0.7, 0.014, g.z - 0.3], [WORK_LIGHT.x - 0.4, 0.014, WORK_LIGHT.z + 0.35], [WORK_LIGHT.x - 0.05, 0.03, WORK_LIGHT.z + 0.05], [WORK_LIGHT.x - 0.035, 0.9, WORK_LIGHT.z], [WORK_LIGHT.x - 0.03, 1.8, WORK_LIGHT.z]], 0.012, '#c4631a');
  const [kx, kz] = [WORK_LIGHT.x - 0.9, WORK_LIGHT.z + 1.4];
  things.box([0.52, 0.13, 0.36], [kx, 0.066, kz], '#a7adb1');
  things.box([0.47, 0.01, 0.31], [kx, 0.133, kz], '#15181a');
  things.box([0.52, 0.35, 0.035], [kx, 0.31, kz - 0.215], '#a7adb1', [-0.22, 0, 0]);
  for (let i = 0; i < 6; i++) things.add(new CylinderGeometry(0.018, 0.018, 0.09, 8).translate(kx - 0.18 + i * 0.05, 0.17, kz - 0.06), i % 2 ? '#c9d2d6' : '#d58b2a');
  things.box([0.14, 0.05, 0.09], [kx + 0.15, 0.16, kz + 0.02], '#e7e4da');

  for (const c of CLUTTER) clutter(wood, things, c);

  // Iron drain covers in the yard, and cleats along the pier.
  for (const [x, z] of [[-12, 18], [13, 22], [-3, 27.5]] as const) {
    things.box([0.7, 0.02, 0.5], [x, 0.006, z], '#0b0c0d');
    for (let i = 0; i < 7; i++) things.box([0.04, 0.024, 0.5], [x - 0.3 + i * 0.1, 0.01, z], '#3c4246');
  }
  for (const z of [-11, -26, -44, -57]) {
    for (const s of [-1, 1]) {
      things.add(new BoxGeometry(0.07, 0.07, 0.14).translate(s * (side - 0.19), 0.235, z), '#34393c');
      things.bar([s * (side - 0.19), 0.285, z - 0.17], [s * (side - 0.19), 0.285, z + 0.17], 0.024, '#34393c');
    }
  }
  things.add(new TorusGeometry(0.11, 0.018, 6, 18).rotateX(Math.PI / 2).translate(-side + 0.19, 0.29, -11), ROPE);
  return { wood: wood.join(), things: things.join() };
}

/** Everything that makes the pier look used. Two draw calls. */
export function PierDetails() {
  const made = useMemo(
    () => ({
      ...harbour(),
      timber: weathered('wood', { vertexColors: true, roughness: 0.6 }),
      paint: weathered('paint', { vertexColors: true, roughness: 0.5 }),
    }),
    [],
  );
  useEffect(() => () => Object.values(made).forEach((m) => m.dispose()), [made]);
  return (
    <>
      <mesh geometry={made.wood} material={made.timber} castShadow receiveShadow />
      <mesh geometry={made.things} material={made.paint} castShadow receiveShadow />
    </>
  );
}
