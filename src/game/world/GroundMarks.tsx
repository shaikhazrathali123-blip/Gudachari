'use client';

import { useEffect, useMemo } from 'react';
import { type BufferGeometry, CanvasTexture, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NO_REFLECTION } from './Reflections';

/**
 * Marks that appear once, laid over the repeating ground: worn paint, oil, tyre tracks, patches and leaves.
 * All are cut from one picture and drawn together.
 */

type Ctx = CanvasRenderingContext2D;
const SIZE = 2048;
const CELL = SIZE / 4;

function randomFrom(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Rubs holes in what was just painted, as years of wheels and rain do. */
function wear(ctx: Ctx, random: () => number, amount: number) {
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < amount; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.15 + random() * 0.6})`;
    const r = 1 + random() ** 3 * 13;
    ctx.beginPath();
    ctx.ellipse(random() * CELL, random() * CELL, r * (1 + random() * 2), r, random() * 3, 0, 7);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** The picture for each kind of mark. Its place in this list is its cell. */
const DRAW: Record<string, (ctx: Ctx, random: () => number) => void> = {
  keepClear(ctx, random) {
    ctx.strokeStyle = ctx.fillStyle = 'rgba(206,164,52,0.85)';
    ctx.lineWidth = 15;
    ctx.strokeRect(20, 20, CELL - 40, CELL - 40);
    ctx.save();
    ctx.beginPath();
    ctx.rect(20, 20, CELL - 40, CELL - 40);
    ctx.clip();
    for (let i = -CELL; i < CELL; i += 86) {
      ctx.beginPath();
      ctx.moveTo(i, CELL);
      ctx.lineTo(i + CELL, 0);
      ctx.stroke();
    }
    ctx.restore();
    wear(ctx, random, 1500);
  },
  words(ctx, random) {
    ctx.fillStyle = 'rgba(214,212,200,0.85)';
    ctx.textAlign = 'center';
    ctx.font = '700 150px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('KEEP', CELL / 2, 225, 440);
    ctx.fillText('CLEAR', CELL / 2, 390, 440);
    wear(ctx, random, 1500);
  },
  oil(ctx, random) {
    for (let i = 0; i < 26; i++) {
      const [x, y, r] = [CELL / 2 + (random() - 0.5) * 240, CELL / 2 + (random() - 0.5) * 240, 20 + random() * 105];
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(8,8,10,0.42)');
      g.addColorStop(0.75, 'rgba(8,8,10,0.2)');
      g.addColorStop(1, 'rgba(8,8,10,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = 'rgba(8,8,10,0.5)';
      ctx.beginPath();
      ctx.arc(CELL / 2 + (random() - 0.5) * 420, CELL / 2 + (random() - 0.5) * 420, 1 + random() * 5, 0, 7);
      ctx.fill();
    }
  },
  tracks(ctx, random) {
    for (const x of [140, 372]) {
      for (let y = 0; y < CELL; y += 4) {
        const fade = Math.sin((y / CELL) * Math.PI) * (0.25 + random() * 0.3);
        ctx.fillStyle = `rgba(10,10,12,${fade})`;
        for (let k = 0; k < 5; k++) ctx.fillRect(x - 27 + k * 11 + (y % 8 ? 2 : 0), y, 8, 3);
      }
    }
  },
  patch(ctx, random) {
    ctx.fillStyle = 'rgba(30,32,34,0.8)';
    ctx.beginPath();
    ctx.moveTo(50, 70);
    for (const [x, y] of [[250, 52], [462, 66], [450, 260], [466, 448], [240, 462], [60, 440], [46, 260]] as const) ctx.lineTo(x, y);
    ctx.fill();
    for (let i = 0; i < 5000; i++) {
      ctx.fillStyle = random() > 0.5 ? 'rgba(130,134,138,0.35)' : 'rgba(5,5,6,0.4)';
      ctx.fillRect(56 + random() * 396, 72 + random() * 372, 2.4, 2.4);
    }
    ctx.strokeStyle = 'rgba(6,6,7,0.85)';
    ctx.lineWidth = 7;
    ctx.stroke();
  },
  cracks(ctx, random) {
    const grow = (x: number, y: number, turn: number, wide: number, left: number) => {
      ctx.strokeStyle = 'rgba(6,7,8,0.85)';
      ctx.lineWidth = wide;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let i = 0; i < left; i++) {
        turn += (random() - 0.5) * 0.9;
        x += Math.cos(turn) * 13;
        y += Math.sin(turn) * 13;
        ctx.lineTo(x, y);
        if (wide > 1.6 && random() < 0.14) {
          ctx.stroke();
          grow(x, y, turn + (random() > 0.5 ? 0.9 : -0.9), wide * 0.6, left - i);
          ctx.strokeStyle = 'rgba(6,7,8,0.85)';
          ctx.lineWidth = wide;
          ctx.beginPath();
          ctx.moveTo(x, y);
        }
      }
      ctx.stroke();
    };
    for (let i = 0; i < 4; i++) grow(CELL / 2, CELL / 2, i * 1.6 + random(), 4, 16);
    // Moss along the cracks.
    for (let i = 0; i < 130; i++) {
      const [a, r] = [random() * 7, random() * 170];
      ctx.fillStyle = `rgba(${44 + random() * 26},${62 + random() * 24},28,0.6)`;
      ctx.fillRect(CELL / 2 + Math.cos(a) * r, CELL / 2 + Math.sin(a) * r, 2 + random() * 4, 2 + random() * 4);
    }
  },
  litter(ctx, random) {
    for (let i = 0; i < 85; i++) {
      const tone = random();
      ctx.save();
      ctx.translate(30 + random() * (CELL - 60), 30 + random() * (CELL - 60));
      ctx.rotate(random() * 7);
      ctx.fillStyle = tone > 0.86 ? 'rgba(196,196,186,0.9)' : `rgba(${74 + tone * 60},${48 + tone * 34},22,0.95)`;
      ctx.beginPath();
      if (tone > 0.86) ctx.rect(-3, -2, 13, 4);
      else {
        ctx.moveTo(-9, 0);
        ctx.quadraticCurveTo(0, -7, 10, 0);
        ctx.quadraticCurveTo(0, 7, -9, 0);
      }
      ctx.fill();
      ctx.restore();
    }
  },
  numberNine(ctx, random) {
    ctx.fillStyle = 'rgba(214,212,200,0.8)';
    ctx.textAlign = 'center';
    ctx.font = '700 430px Arial, sans-serif';
    ctx.fillText('9', CELL / 2, 410);
    wear(ctx, random, 1900);
  },
};
const KINDS = Object.keys(DRAW);

interface Mark {
  kind: string;
  x: number;
  z: number;
  size: number | [number, number];
  turn?: number;
}

const MARKS: Mark[] = [
  // The way on to the pier.
  { kind: 'keepClear', x: 0, z: 4.2, size: [10, 5] },
  { kind: 'words', x: 0, z: 9.2, size: 3.6 },
  { kind: 'numberNine', x: 0, z: 15, size: 4.2 },
  // Old berths along the quay.
  ...[-26, -18.5, 21.5, 28].map((x) => ({ kind: 'keepClear', x, z: 6.8, size: [4.5, 5.4] as [number, number] })),
  { kind: 'oil', x: -8.4, z: 9.6, size: 3.2 },
  { kind: 'oil', x: 10, z: 12.6, size: 3 },
  { kind: 'oil', x: -20, z: 20, size: 5 },
  { kind: 'oil', x: 16, z: 25, size: 4.4 },
  { kind: 'oil', x: -5, z: -13, size: 1.8 },
  { kind: 'tracks', x: 1, z: 29, size: [3.2, 13], turn: 0.06 },
  { kind: 'tracks', x: -5, z: 19, size: [3.2, 12], turn: 0.62 },
  { kind: 'tracks', x: 6.8, z: 20, size: [3.2, 12], turn: -0.5 },
  { kind: 'patch', x: -14, z: 26, size: 4.6, turn: 0.1 },
  { kind: 'patch', x: 23, z: 17, size: 5.4, turn: -0.08 },
  { kind: 'patch', x: 5.5, z: 31, size: 3.4, turn: 0.2 },
  { kind: 'cracks', x: -9, z: 15.5, size: 5, turn: 1 },
  { kind: 'cracks', x: 12, z: 8, size: 4.4, turn: 2.3 },
  { kind: 'cracks', x: 27, z: 27, size: 6 },
  { kind: 'cracks', x: -27, z: 14, size: 5.5, turn: 4 },
  { kind: 'cracks', x: 2.5, z: 23, size: 4.6, turn: 5.1 },
  { kind: 'litter', x: -30, z: 4, size: 3.6 },
  { kind: 'litter', x: 14.4, z: 2, size: 2.6, turn: 2 },
  { kind: 'litter', x: 30, z: 33, size: 4, turn: 1 },
  { kind: 'litter', x: -29, z: 33, size: 4.4, turn: 3 },
  { kind: 'litter', x: -5.6, z: -9.5, size: 2.2, turn: 1.4 },
  { kind: 'litter', x: 5.6, z: -21, size: 2.2, turn: 0.4 },
];

function build(): { shape: BufferGeometry; material: MeshStandardMaterial } {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = CELL * 2;
  const page = canvas.getContext('2d')!;
  KINDS.forEach((kind, i) => {
    const cell = document.createElement('canvas');
    cell.width = cell.height = CELL;
    DRAW[kind]!(cell.getContext('2d')!, randomFrom(i * 97 + 11));
    page.drawImage(cell, (i % 4) * CELL, Math.floor(i / 4) * CELL);
  });
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  const shapes = MARKS.map(({ kind, x, z, size, turn = 0 }, n) => {
    const [w, d] = typeof size === 'number' ? [size, size] : size;
    const i = KINDS.indexOf(kind);
    const g = new PlaneGeometry(w, d).rotateX(-Math.PI / 2).rotateY(turn).translate(x, 0.004 + (n % 5) * 0.0006, z);
    const uv = g.getAttribute('uv');
    for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % 4) + 0.01 + uv.getX(k) * 0.98) / 4, 1 - (Math.floor(i / 4) + 1 - (0.01 + uv.getY(k) * 0.98)) / 2);
    return g;
  });
  const material = new MeshStandardMaterial({
    map, transparent: true, depthWrite: false, roughness: 0.42, envMapIntensity: 0.5, color: '#b0b0b0',
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  return { shape: mergeGeometries(shapes)!, material };
}

export function GroundMarks() {
  const made = useMemo(build, []);
  useEffect(
    () => () => {
      made.shape.dispose();
      made.material.map!.dispose();
      made.material.dispose();
    },
    [made],
  );
  return <mesh geometry={made.shape} material={made.material} receiveShadow layers={NO_REFLECTION} />;
}
