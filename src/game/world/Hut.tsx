'use client';

import { useEffect, useMemo } from 'react';
import { type BufferGeometry, CanvasTexture, CylinderGeometry, PlaneGeometry, SRGBColorSpace } from 'three';
import { Parts } from './parts';
import { HUT } from './pier9';
import { weathered } from './weathered';

const { x: X, z: Z } = HUT;
const [WEST, EAST, BACK, FRONT, TOP] = [X - 1.3, X + 1.3, Z - 1.1, Z + 1.1, 2.46];
const DOOR = { left: X - 0.95, right: X - 0.05, top: 2.08 };
const WINDOW = { left: X + 0.2, right: X + 1, low: 1.14, top: 1.86 };
const [TRIM, DARK, STEEL] = ['#dcdcd2', '#1f3d4c', '#59616a'];

/** Walls of overlapping boards. Their outer edge is where the plain walls used to be, so clues still hang right. */
function woodwork(): BufferGeometry {
  const p = new Parts();
  p.box([2.5, TOP, 2.1], [X, TOP / 2, Z], '#23282a');
  const rows = 17;
  const high = TOP / rows;
  for (let i = 0; i < rows; i++) {
    const y = (i + 0.5) * high;
    const shade = ['#a9b2ae', '#a1aba8', '#b0b7b1', '#9ba6a4'][(i * 7) % 4]!;
    const across = (from: number, to: number, z: number, lean: number) => p.box([to - from, high + 0.012, 0.022], [(from + to) / 2, y, z], shade, [lean, 0, 0]);
    across(WEST, EAST, BACK + 0.018, 0.1);
    const spans: [number, number][] = [[WEST, EAST]];
    for (const hole of [{ ...DOOR, low: 0 }, WINDOW]) {
      if (y + high / 2 < hole.low || y - high / 2 > hole.top) continue;
      const last = spans.pop()!;
      spans.push([last[0], hole.left], [hole.right, last[1]]);
    }
    for (const [a, b] of spans) across(a, b, FRONT - 0.018, -0.1);
    for (const [x, lean] of [[WEST + 0.018, -0.1], [EAST - 0.018, 0.1]] as const) p.box([0.022, high + 0.012, 2.2], [x, y, Z], shade, [0, 0, lean]);
  }
  for (const x of [WEST, EAST]) for (const z of [BACK, FRONT]) p.box([0.1, TOP, 0.1], [x + (x < X ? 0.03 : -0.03), TOP / 2, z + (z < Z ? 0.03 : -0.03)], TRIM);
  // Door: five planks and two crosspieces, a little open to the weather.
  for (let i = 0; i < 5; i++) p.box([0.168, 2.02, 0.03], [DOOR.left + 0.09 + i * 0.18, 1.03, FRONT - 0.03], DARK);
  for (const y of [0.32, 1.72]) p.box([0.84, 0.13, 0.02], [(DOOR.left + DOOR.right) / 2, y, FRONT - 0.008], '#1a3340');
  for (const x of [DOOR.left - 0.035, DOOR.right + 0.035]) p.box([0.07, DOOR.top + 0.06, 0.06], [x, (DOOR.top + 0.06) / 2, FRONT], TRIM);
  p.box([1.1, 0.08, 0.09], [(DOOR.left + DOOR.right) / 2, DOOR.top + 0.05, FRONT + 0.01], TRIM);
  // Window frame, bars and sill.
  const mid = (WINDOW.left + WINDOW.right) / 2;
  const tall = WINDOW.top - WINDOW.low;
  for (const x of [WINDOW.left, WINDOW.right]) p.box([0.06, tall + 0.1, 0.06], [x, WINDOW.low + tall / 2, FRONT], TRIM);
  p.box([0.028, tall, 0.035], [mid, WINDOW.low + tall / 2, FRONT - 0.012], TRIM);
  p.box([0.8, 0.028, 0.035], [mid, WINDOW.low + tall * 0.55, FRONT - 0.012], TRIM);
  p.box([0.9, 0.06, 0.06], [mid, WINDOW.top + 0.03, FRONT], TRIM);
  p.box([0.98, 0.045, 0.13], [mid, WINDOW.low - 0.03, FRONT + 0.03], TRIM, [0.12, 0, 0]);
  // Boards under the edge of the roof.
  for (const [z, y] of [[FRONT + 0.19, 2.6], [BACK - 0.19, 2.44]] as const) p.box([2.96, 0.13, 0.03], [X, y, z], TRIM);
  return p.join();
}

function metalwork(): BufferGeometry {
  const p = new Parts();
  // A wavy iron roof that falls towards the sea.
  const roof = new PlaneGeometry(3.04, 2.66, 156, 1).rotateX(-Math.PI / 2);
  const at = roof.getAttribute('position');
  for (let i = 0; i < at.count; i++) at.setY(i, Math.sin((at.getX(i) / 0.078) * Math.PI * 2) * 0.013);
  roof.computeVertexNormals();
  p.add(roof.rotateX(-0.062).translate(X, 2.62, Z), '#5b6468');
  p.box([2.96, 0.03, 2.56], [X, 2.585, Z], '#2b3032', [-0.062, 0, 0]);
  // Gutter and drainpipe on the seaward side.
  p.box([3.0, 0.07, 0.09], [X, 2.42, BACK - 0.25], '#3d4549');
  p.bar([WEST + 0.1, 2.4, BACK - 0.24], [WEST + 0.1, 2.15, BACK - 0.06], 0.032, '#3d4549');
  p.bar([WEST + 0.1, 2.17, BACK - 0.06], [WEST + 0.1, 0.05, BACK - 0.06], 0.032, '#3d4549');
  // Hinges, handle and padlock.
  for (const y of [0.32, 1.72]) p.box([0.34, 0.045, 0.012], [DOOR.left + 0.19, y, FRONT + 0.007], '#24282b');
  p.bar([DOOR.right - 0.1, 0.98, FRONT + 0.05], [DOOR.right - 0.1, 1.14, FRONT + 0.05], 0.011, STEEL);
  for (const y of [0.98, 1.14]) p.bar([DOOR.right - 0.1, y, FRONT - 0.02], [DOOR.right - 0.1, y, FRONT + 0.05], 0.009, STEEL);
  p.box([0.055, 0.06, 0.028], [DOOR.right - 0.05, 1.26, FRONT + 0.03], '#8b7a3c');
  p.box([0.86, 0.035, 0.3], [(DOOR.left + DOOR.right) / 2, 0.018, FRONT + 0.17], '#3b4144');
  // The lamp over the door.
  p.bar([X - 0.6, 2.36, FRONT], [X - 0.6, 2.4, FRONT + 0.26], 0.014, STEEL);
  p.add(new CylinderGeometry(0.05, 0.15, 0.09, 18, 1, true).translate(X - 0.6, 2.36, FRONT + 0.27), '#2c4a3c');
  // Power box and cable on the west wall, and a vent.
  p.box([0.1, 0.42, 0.3], [WEST - 0.04, 1.5, Z + 0.45], '#7b8287');
  p.bar([WEST - 0.03, 1.7, Z + 0.45], [WEST - 0.03, 2.5, Z + 0.45], 0.013, '#1c1f21');
  p.bar([WEST - 0.03, 0.02, Z + 0.45], [WEST - 0.03, 1.3, Z + 0.45], 0.016, '#4c5357');
  for (let i = 0; i < 5; i++) p.box([0.02, 0.012, 0.3], [WEST - 0.012, 2 + i * 0.045, Z - 0.5], '#4c5357', [0, 0, 0.6]);
  // Weather mast: a wind vane and three spinning cups.
  const [mx, mz] = [EAST - 0.2, Z + 0.7];
  p.bar([mx, 2.4, mz], [mx, 5.2, mz], 0.026, STEEL);
  p.bar([mx - 0.4, 4.7, mz], [mx + 0.4, 4.7, mz], 0.012, STEEL);
  p.box([0.24, 0.16, 0.008], [mx - 0.42, 4.84, mz], STEEL);
  p.bar([mx - 0.4, 4.7, mz], [mx - 0.4, 4.86, mz], 0.01, STEEL);
  for (const a of [0, 2.1, 4.2]) {
    const [cx, cz] = [mx + 0.4 + Math.cos(a) * 0.12, mz + Math.sin(a) * 0.12];
    p.bar([mx + 0.4, 4.86, mz], [cx, 4.86, cz], 0.006, STEEL);
    p.add(new CylinderGeometry(0.035, 0.008, 0.05, 10).rotateX(Math.PI / 2).rotateY(-a).translate(cx, 4.86, cz), '#22282b');
  }
  p.bar([mx + 0.4, 4.7, mz], [mx + 0.4, 4.88, mz], 0.009, STEEL);
  for (const [dx, dz] of [[-1.3, -0.4], [0.05, -1.5]] as const) p.bar([mx, 4.1, mz], [mx + dx, 2.62, mz + dz], 0.005, '#8d9498', 4);
  return p.join();
}

function picture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The room behind the glass: a desk lamp, shelves of files and a wall of dials. */
const room = () =>
  picture(512, 460, (ctx) => {
    ctx.fillStyle = '#1a1712';
    ctx.fillRect(0, 0, 512, 460);
    const glow = ctx.createRadialGradient(360, 250, 10, 360, 250, 420);
    glow.addColorStop(0, '#d99a4a');
    glow.addColorStop(0.3, '#6e4a24');
    glow.addColorStop(1, 'rgba(20,16,12,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 512, 460);
    for (const y of [92, 178]) {
      ctx.fillStyle = '#2b1f14';
      ctx.fillRect(24, y, 230, 9);
      for (let i = 0; i < 13; i++) {
        ctx.fillStyle = ['#4b5a55', '#6b3b2b', '#73664a', '#2f3f4c'][(i * 5 + y) % 4]!;
        const tall = 46 + ((i * 13) % 20);
        ctx.fillRect(30 + i * 17, y - tall, 14, tall);
      }
    }
    for (const [x, y, r] of [[318, 84, 34], [398, 84, 34], [462, 100, 22]] as const) {
      ctx.fillStyle = '#17191a';
      ctx.beginPath();
      ctx.arc(x, y, r + 5, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#cbbd97';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.fill();
      ctx.strokeStyle = '#241d15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + r * 0.6, y - r * 0.5);
      ctx.stroke();
    }
    ctx.fillStyle = '#20160e';
    ctx.fillRect(0, 352, 512, 108);
    ctx.fillStyle = '#d8cfb4';
    ctx.fillRect(90, 338, 110, 14);
    ctx.strokeStyle = '#15110d';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(400, 352);
    ctx.lineTo(414, 270);
    ctx.lineTo(362, 226);
    ctx.stroke();
    ctx.fillStyle = '#2f4a3a';
    ctx.beginPath();
    ctx.moveTo(338, 250);
    ctx.lineTo(392, 250);
    ctx.lineTo(374, 210);
    ctx.lineTo(354, 210);
    ctx.fill();
    ctx.fillStyle = '#ffe2a6';
    ctx.fillRect(340, 249, 50, 7);
    // Rain and dirt on the glass.
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(200,215,230,${0.05 + ((i * 7) % 5) * 0.02})`;
      ctx.fillRect((i * 149) % 512, (i * 83) % 460, 1.5, 6 + ((i * 11) % 34));
    }
    const dirt = ctx.createRadialGradient(256, 220, 170, 256, 220, 340);
    dirt.addColorStop(0, 'rgba(12,14,15,0)');
    dirt.addColorStop(1, 'rgba(12,14,15,0.85)');
    ctx.fillStyle = dirt;
    ctx.fillRect(0, 0, 512, 460);
  });

const sign = () =>
  picture(512, 150, (ctx) => {
    ctx.fillStyle = '#1f3d4c';
    ctx.fillRect(0, 0, 512, 150);
    ctx.strokeStyle = '#d5d8d2';
    ctx.lineWidth = 5;
    ctx.strokeRect(9, 9, 494, 132);
    ctx.fillStyle = '#dfe2dc';
    ctx.textAlign = 'center';
    ctx.font = '700 50px Georgia, serif';
    ctx.fillText('TIDE STATION', 256, 68);
    ctx.font = '600 27px "Segoe UI", Arial, sans-serif';
    ctx.fillText('City of Visakhapatnam · Water', 256, 114);
    for (const [x, y] of [[24, 24], [488, 24], [24, 126], [488, 126]] as const) {
      ctx.fillStyle = '#7d4a2c';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, 7);
      ctx.fill();
    }
  });

export function Hut() {
  const made = useMemo(
    () => ({
      wood: woodwork(),
      metal: metalwork(),
      paint: weathered('paint', { vertexColors: true, roughness: 0.55 }),
      iron: weathered('metal', { vertexColors: true, roughness: 0.45, metalness: 0.25, side: 2 }),
      room: room(),
      sign: sign(),
    }),
    [],
  );
  useEffect(() => () => Object.values(made).forEach((m) => m.dispose()), [made]);
  const mid = (WINDOW.left + WINDOW.right) / 2;
  return (
    <>
      <mesh geometry={made.wood} material={made.paint} castShadow receiveShadow />
      <mesh geometry={made.metal} material={made.iron} castShadow />
      <mesh position={[mid, (WINDOW.low + WINDOW.top) / 2, FRONT - 0.045]}>
        <planeGeometry args={[0.8, WINDOW.top - WINDOW.low]} />
        <meshStandardMaterial map={made.room} emissiveMap={made.room} emissive="#ffffff" emissiveIntensity={0.9} roughness={0.1} />
      </mesh>
      <mesh position={[mid, 2.12, FRONT + 0.012]}>
        <planeGeometry args={[0.92, 0.27]} />
        <meshStandardMaterial map={made.sign} roughness={0.5} />
      </mesh>
    </>
  );
}
