import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

/** Ground pictures drawn in code, so there is nothing to download and no licence to track. */

type Ctx = CanvasRenderingContext2D;

function texture(size: number, draw: (ctx: Ctx, s: number, random: () => number) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  draw(canvas.getContext('2d')!, size, random);
  const t = new CanvasTexture(canvas);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = SRGBColorSpace;
  return t;
}

function speckle(ctx: Ctx, s: number, random: () => number, count: number, light: string, dark: string, max: number) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = random() > 0.5 ? light : dark;
    const r = 0.4 + random() * max;
    ctx.fillRect(random() * s, random() * s, r, r);
  }
}

function stains(ctx: Ctx, s: number, random: () => number, count: number, colour: string) {
  for (let i = 0; i < count; i++) {
    const [x, y, r] = [random() * s, random() * s, (0.04 + random() * 0.14) * s];
    // Drawn at every edge too, so the picture repeats without a seam.
    for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) {
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, colour);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
}

/** Covers 13 by 13 metres: the full width between the walls, with a centre line and kerb lines. */
export const roadTexture = () =>
  texture(1024, (ctx, s, random) => {
    ctx.fillStyle = '#4b4e52';
    ctx.fillRect(0, 0, s, s);
    stains(ctx, s, random, 14, 'rgba(20,22,25,0.5)');
    speckle(ctx, s, random, 60000, 'rgba(190,195,200,0.22)', 'rgba(10,12,14,0.35)', 1.6);
    const m = s / 13;
    // Pavements.
    for (const x of [0, 11]) {
      ctx.fillStyle = '#6b6d6e';
      ctx.fillRect(x * m, 0, 2 * m, s);
      ctx.fillStyle = 'rgba(20,22,24,0.55)';
      for (let k = 0; k <= 13; k++) ctx.fillRect(x * m, k * m, 2 * m, 2.5);
    }
    ctx.fillStyle = '#8b8d8c';
    ctx.fillRect(1.86 * m, 0, 0.14 * m, s);
    ctx.fillRect(11 * m, 0, 0.14 * m, s);
    speckle(ctx, s, random, 16000, 'rgba(200,200,200,0.12)', 'rgba(10,12,14,0.3)', 2);
    ctx.fillStyle = 'rgba(214,212,200,0.82)';
    for (const y of [0.6, 7.1]) ctx.fillRect(6.44 * m, y * m, 0.12 * m, 3 * m);
    ctx.fillStyle = 'rgba(205,170,60,0.75)';
    for (const x of [2.25, 2.45, 10.45, 10.65]) ctx.fillRect(x * m, 0, 0.08 * m, s);
  });

/** Concrete slabs, 8 by 8 metres. */
export const yardTexture = () =>
  texture(1024, (ctx, s, random) => {
    ctx.fillStyle = '#66696a';
    ctx.fillRect(0, 0, s, s);
    stains(ctx, s, random, 26, 'rgba(24,24,24,0.42)');
    stains(ctx, s, random, 5, 'rgba(96,54,28,0.3)');
    speckle(ctx, s, random, 52000, 'rgba(215,218,216,0.16)', 'rgba(14,15,16,0.3)', 2);
    ctx.fillStyle = 'rgba(16,17,18,0.8)';
    for (const p of [0, s / 2]) {
      ctx.fillRect(p, 0, 5, s);
      ctx.fillRect(0, p, s, 5);
    }
    ctx.strokeStyle = 'rgba(14,15,16,0.55)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 9; i++) {
      let [x, y] = [random() * s, random() * s];
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 14; k++) {
        x += (random() - 0.5) * 46;
        y += (random() - 0.3) * 34;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });

/** Pier boards, 4 by 4 metres. */
export const deckTexture = () =>
  texture(1024, (ctx, s, random) => {
    const boards = 18;
    const h = s / boards;
    for (let i = 0; i < boards; i++) {
      const tone = 62 + random() * 26;
      ctx.fillStyle = `rgb(${tone * 1.12},${tone},${tone * 0.84})`;
      ctx.fillRect(0, i * h, s, h);
      for (let k = 0; k < 60; k++) {
        ctx.fillStyle = random() > 0.55 ? 'rgba(20,14,10,0.2)' : 'rgba(200,190,170,0.07)';
        ctx.fillRect(random() * s, i * h + random() * h, 60 + random() * 380, 1 + random() * 1.6);
      }
      ctx.fillStyle = 'rgba(6,6,7,0.92)';
      ctx.fillRect(0, i * h, s, 5);
      const joint = random() * s;
      ctx.fillRect(joint, i * h, 4, h);
      ctx.fillStyle = 'rgba(60,34,22,0.9)';
      for (const x of [s * 0.13, s * 0.63, joint + 12, joint - 14]) {
        ctx.beginPath();
        ctx.arc((x + s) % s, (i + 0.5) * h, 4, 0, 7);
        ctx.fill();
      }
    }
    stains(ctx, s, random, 12, 'rgba(18,26,18,0.4)');
  });

/** Mesh fencing that repeats every 0.5 metres. Clear between the wires. */
export const fenceTexture = () =>
  texture(128, (ctx, s) => {
    ctx.strokeStyle = 'rgba(150,158,165,0.9)';
    ctx.lineWidth = 3;
    for (let i = -4; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo((i * s) / 4, 0);
      ctx.lineTo((i * s) / 4 + s, s);
      ctx.moveTo((i * s) / 4 + s, 0);
      ctx.lineTo((i * s) / 4, s);
      ctx.stroke();
    }
  });

export const tapeTexture = () =>
  texture(256, (ctx, s) => {
    ctx.fillStyle = '#d9dde0';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#1d4f9e';
    for (const x of [-0.5, 0.5]) {
      ctx.beginPath();
      ctx.moveTo((x + 0.1) * s, s);
      ctx.lineTo((x + 0.6) * s, s);
      ctx.lineTo((x + 0.9) * s, 0);
      ctx.lineTo((x + 0.4) * s, 0);
      ctx.fill();
    }
  });
