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

/** Pier boards, 4 by 4 metres: grain that bends around knots, split ends, rusty bolts and worn middles. */
export const deckTexture = () =>
  texture(2048, (ctx, s, random) => {
    const boards = 18;
    const h = s / boards;
    for (let i = 0; i < boards; i++) {
      const top = i * h;
      const tone = 58 + random() * 34;
      const warm = 0.8 + random() * 0.12;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, top, s, h);
      ctx.clip();
      ctx.fillStyle = `rgb(${tone * 1.1},${tone},${tone * warm})`;
      ctx.fillRect(0, top, s, h);
      const knots = Array.from({ length: 1 + Math.floor(random() * 3) }, () => ({ x: (0.08 + random() * 0.84) * s, y: top + h * (0.25 + random() * 0.5), r: 7 + random() * 11 }));
      for (let k = 0; k < 46; k++) {
        const y = top + (k / 46) * h + random() * 3;
        const wave = random() * 7;
        ctx.strokeStyle = random() > 0.4 ? `rgba(18,13,9,${0.1 + random() * 0.32})` : `rgba(205,196,176,${0.04 + random() * 0.1})`;
        ctx.lineWidth = 0.7 + random() * 1.7;
        ctx.beginPath();
        for (let x = 0; x <= s; x += 32) {
          let bend = Math.sin((x / s) * Math.PI * 4 + wave) * 2.2;
          for (const n of knots) bend += Math.sign(y - n.y || 1) * n.r * 1.5 * Math.exp(-(((x - n.x) / (n.r * 4)) ** 2) - ((y - n.y) / (n.r * 2.2)) ** 2);
          if (x) ctx.lineTo(x, y + bend);
          else ctx.moveTo(x, y + bend);
        }
        ctx.stroke();
      }
      for (const n of knots) {
        for (let r = n.r; r > 1; r -= 2.6) {
          ctx.strokeStyle = `rgba(20,12,7,${0.75 - (r / n.r) * 0.35})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(n.x, n.y, r * 1.35, r * 0.8, 0, 0, 7);
          ctx.stroke();
        }
      }
      // Edges are darker and green, and the middle is worn pale by feet.
      const across = ctx.createLinearGradient(0, top, 0, top + h);
      across.addColorStop(0, 'rgba(12,16,11,0.6)');
      across.addColorStop(0.16, 'rgba(12,16,11,0.05)');
      across.addColorStop(0.5, 'rgba(210,204,190,0.07)');
      across.addColorStop(0.84, 'rgba(12,16,11,0.05)');
      across.addColorStop(1, 'rgba(12,16,11,0.6)');
      ctx.fillStyle = across;
      ctx.fillRect(0, top, s, h);
      ctx.restore();
      ctx.fillStyle = 'rgba(4,4,5,0.96)';
      ctx.fillRect(0, top, s, 9);
      const joint = random() * s;
      ctx.fillRect(joint, top, 7, h);
      for (let k = 0; k < 7; k++) {
        const left = random() > 0.5;
        ctx.fillRect(left ? joint - 20 - random() * 90 : joint, top + (0.15 + random() * 0.7) * h, 30 + random() * 80, 1.6);
      }
      for (const x of [s * 0.13, s * 0.63, joint + 26, joint - 24]) {
        const [cx, cy] = [(x + s) % s, top + h / 2];
        const rust = ctx.createLinearGradient(cx - 46, 0, cx + 46, 0);
        rust.addColorStop(0, 'rgba(92,46,22,0)');
        rust.addColorStop(0.5, 'rgba(92,46,22,0.55)');
        rust.addColorStop(1, 'rgba(92,46,22,0)');
        ctx.fillStyle = rust;
        ctx.fillRect(cx - 46, cy - 9, 92, 18);
        ctx.fillStyle = '#1b1310';
        ctx.beginPath();
        ctx.arc(cx, cy, 9, 0, 7);
        ctx.fill();
        ctx.fillStyle = '#5d3d2a';
        ctx.beginPath();
        ctx.arc(cx - 1, cy - 1, 6.5, 0, 7);
        ctx.fill();
      }
    }
    stains(ctx, s, random, 14, 'rgba(16,24,16,0.42)');
    stains(ctx, s, random, 6, 'rgba(190,190,180,0.09)');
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
