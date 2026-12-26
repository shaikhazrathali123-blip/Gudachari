import { CanvasTexture, NoColorSpace } from 'three';

/**
 * The city of Port Verity all round the horizon, drawn once on a canvas.
 * Four strips, each half a circle wide: far and near to the north, then far and near to the south.
 * The picture holds no real colours: red is the tone of the wall, green warm light, blue cold light.
 */
type Ctx = CanvasRenderingContext2D;
export const ART = { width: 4096, height: 1024, strip: 256 } as const;
/** Pixels for each degree of the horizon. */
const DEG = ART.width / 180;
/** The horizon is this far above the foot of a strip. */
const SHORE = 14;

const tone = (r: number, warm = 0, cold = 0) => `rgb(${Math.round(r * 255)},${Math.round(warm * 255)},${Math.round(cold * 255)})`;

/** One strip. Places are in degrees from its middle, heights in pixels above the shore. */
class Strip {
  private seed: number;
  constructor(
    private readonly ctx: Ctx,
    private readonly foot: number,
    seed: number,
  ) {
    this.seed = seed;
  }

  luck() {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  }

  x(deg: number) {
    return (deg + 90) * DEG;
  }

  y(up: number) {
    return this.foot - SHORE - up;
  }

  rect(x: number, up: number, w: number, h: number, colour: string) {
    this.ctx.fillStyle = colour;
    this.ctx.fillRect(x, this.y(up + h), w, h);
  }

  shape(points: readonly (readonly [number, number])[], colour: string) {
    this.ctx.fillStyle = colour;
    this.ctx.beginPath();
    for (const [x, up] of points) this.ctx.lineTo(x, this.y(up));
    this.ctx.closePath();
    this.ctx.fill();
  }

  line(x1: number, up1: number, x2: number, up2: number, w: number, colour: string) {
    this.ctx.strokeStyle = colour;
    this.ctx.lineWidth = w;
    this.ctx.beginPath();
    this.ctx.moveTo(x1, this.y(up1));
    this.ctx.lineTo(x2, this.y(up2));
    this.ctx.stroke();
  }

  /** Land from one place to another, with a soft uneven top. */
  land(from: number, to: number, high: number, r: number, rough = 1) {
    const pts: [number, number][] = [[this.x(from), -SHORE - 2]];
    const n = Math.max(8, Math.round((to - from) * 2.5));
    const [a, b, c] = [this.luck() * 9, this.luck() * 9, this.luck() * 9];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const ends = Math.min(1, t * 6, (1 - t) * 6);
      const wave = 0.62 + 0.2 * Math.sin(t * 7 + a) + 0.12 * Math.sin(t * 19 + b) + 0.06 * Math.sin(t * 47 + c) * rough;
      pts.push([this.x(from + (to - from) * t), high * wave * ends ** 0.6]);
    }
    pts.push([this.x(to), -SHORE - 2]);
    this.shape(pts, tone(r));
  }

  windows(x: number, up: number, w: number, h: number, r: number, chance: number, step = 4) {
    for (let j = up + 3; j < up + h - 3; j += step) {
      const floor = this.luck();
      for (let i = x + 2; i < x + w - 2.5; i += step * 0.8) {
        if (this.luck() > chance * (floor > 0.86 ? 3.4 : 0.8)) continue;
        const bright = 0.35 + this.luck() * 0.65;
        this.rect(i, j, 1.5, 1.7, this.luck() > 0.24 ? tone(r, bright) : tone(r, bright * 0.15, bright * 0.8));
      }
    }
  }

  tower(x: number, w: number, h: number, r: number, lit: number) {
    const kind = Math.floor(this.luck() * 6);
    this.rect(x, -SHORE, w, h + SHORE, tone(r));
    this.rect(x + w * 0.62, -SHORE, w * 0.38, h + SHORE, tone(r * 0.72));
    if (kind === 0) this.rect(x + w * 0.2, h, w * 0.55, h * 0.12, tone(r * 0.9));
    if (kind === 1) {
      this.rect(x + w * 0.18, h, w * 0.64, h * 0.1, tone(r));
      this.rect(x + w * 0.32, h * 1.1, w * 0.36, h * 0.08, tone(r * 0.9));
      this.line(x + w / 2, h * 1.18, x + w / 2, h * 1.38, 1.4, tone(r * 0.8));
    }
    if (kind === 2) this.shape([[x, h], [x + w, h], [x + w, h + w * 0.55]], tone(r * 0.88));
    if (kind === 3) this.shape([[x + w * 0.1, h], [x + w * 0.9, h], [x + w * 0.5, h + w * 1.1]], tone(r * 0.85));
    if (kind === 4) for (const at of [0.25, 0.7]) this.line(x + w * at, h, x + w * at, h + 7 + this.luck() * 12, 1, tone(r * 0.8));
    if (kind > 2) for (let i = 0; i < 3; i++) this.rect(x + this.luck() * w * 0.8, h, 3 + this.luck() * 4, 2 + this.luck() * 3, tone(r * 0.8));
    this.windows(x, 0, w, h, r, lit);
  }

  /** Low houses side by side, with gables, chimney pots and lamps in the street below. */
  roofs(from: number, to: number, low: number, high: number, r: number, lit: number) {
    for (let x = this.x(from); x < this.x(to);) {
      const [w, h] = [10 + this.luck() * 26, low + this.luck() * (high - low)];
      const mine = r * (0.8 + this.luck() * 0.4);
      this.rect(x, -SHORE, w, h + SHORE, tone(mine));
      if (this.luck() > 0.35) this.shape([[x - 1, h], [x + w + 1, h], [x + w * (0.3 + this.luck() * 0.4), h + w * 0.34]], tone(mine * 0.72));
      if (this.luck() > 0.4) this.rect(x + w * 0.2, h, 3, 5 + w * 0.22, tone(mine * 0.7));
      this.windows(x, 0, w, h, mine, lit, 5);
      x += w * (0.86 + this.luck() * 0.2);
    }
    for (let x = this.x(from); x < this.x(to); x += 13 + this.luck() * 30) this.rect(x, 1 + this.luck() * 3, 2, 2, tone(r, 1));
  }

  church(deg: number, h: number, r: number) {
    const [x, w] = [this.x(deg), h * 0.17];
    this.rect(x, -SHORE, w, h * 0.55 + SHORE, tone(r));
    this.shape([[x - 1, h * 0.55], [x + w + 1, h * 0.55], [x + w / 2, h]], tone(r * 0.8));
    this.line(x + w / 2, h - 2, x + w / 2, h + 7, 1.2, tone(r * 0.7));
    this.rect(x + w, -SHORE, w * 3.1, h * 0.27 + SHORE, tone(r * 0.95));
    this.shape([[x + w, h * 0.27], [x + w * 4.2, h * 0.27], [x + w * 3.9, h * 0.42], [x + w, h * 0.42]], tone(r * 0.75));
    for (let i = 0; i < 4; i++) this.rect(x + w * (1.35 + i * 0.7), h * 0.08, 2.4, h * 0.12, tone(r, 0.55));
    this.rect(x + w * 0.36, h * 0.4, w * 0.28, w * 0.28, tone(r, 0.9));
  }

  chimney(deg: number, h: number, r: number, smoke = true) {
    const x = this.x(deg);
    this.shape([[x - 4.5, -SHORE], [x + 4.5, -SHORE], [x + 2.6, h], [x - 2.6, h]], tone(r));
    this.rect(x - 3.4, h - 4, 6.8, 2.6, tone(r * 0.7));
    if (!smoke) return;
    // Smoke leans with the wind and thins out.
    for (let i = 0; i < 26; i++) {
      const t = i / 26;
      const [px, up, size] = [x + t * 118 + Math.sin(i) * 3, h + 5 + t ** 0.7 * 34, 4 + t * 15];
      const g = this.ctx.createRadialGradient(px, this.y(up), 0, px, this.y(up), size);
      const a = (0.32 * (1 - t) ** 1.2).toFixed(3);
      g.addColorStop(0, `rgba(190,0,0,${a})`);
      g.addColorStop(1, 'rgba(190,0,0,0)');
      this.ctx.fillStyle = g;
      this.ctx.fillRect(px - size, this.y(up) - size, size * 2, size * 2);
    }
  }

  crane(deg: number, h: number, r: number, way: 1 | -1) {
    const x = this.x(deg);
    const c = tone(r);
    for (const dx of [-8, 8]) this.line(x + dx, -SHORE, x + dx * 0.85, h * 0.66, 2.2, c);
    this.line(x - 8, h * 0.3, x + 8, h * 0.3, 1.6, c);
    this.line(x - 8, h * 0.3, x + 7, h * 0.64, 1.1, c);
    this.line(x - way * 26, h * 0.68, x + way * 52, h * 0.7, 2.6, c);
    this.line(x + way * 3, h * 0.68, x + way * 5, h, 1.8, c);
    this.line(x + way * 5, h, x + way * 48, h * 0.71, 0.9, c);
    this.line(x + way * 5, h, x - way * 24, h * 0.69, 0.9, c);
    this.rect(x - way * 22 - 5, h * 0.69, 10, 6, c);
    this.line(x + way * 30, h * 0.69, x + way * 30, h * 0.36, 0.8, c);
    for (const at of [-20, 10, 34]) this.rect(x + way * at, h * 0.66, 2, 2, tone(r, 0.25, 0.9));
  }

  gasholder(deg: number, w: number, h: number, r: number) {
    const x = this.x(deg);
    this.rect(x, -SHORE, w, h * 0.55 + SHORE, tone(r));
    this.ctx.fillStyle = tone(r);
    this.ctx.beginPath();
    this.ctx.ellipse(x + w / 2, this.y(h * 0.55), w / 2, h * 0.09, 0, 0, Math.PI * 2);
    this.ctx.fill();
    for (let i = 0; i <= 9; i++) this.line(x - 2 + ((w + 4) * i) / 9, -SHORE, x - 2 + ((w + 4) * i) / 9, h, 1.3, tone(r * 0.75));
    for (const y of [0.36, 0.68, 1]) this.line(x - 3, h * y, x + w + 3, h * y, 1.3, tone(r * 0.75));
  }

  ship(deg: number, long: number, r: number, way: 1 | -1) {
    const x = this.x(deg);
    const at = (t: number) => x + way * t * long;
    this.shape([[at(-0.5), -SHORE], [at(-0.5), 8], [at(0.42), 7], [at(0.52), 11], [at(0.46), -SHORE]], tone(r));
    for (let i = 0; i < 8; i++) this.rect(Math.min(at(-0.24 + i * 0.08), at(-0.17 + i * 0.08)), 7, long * 0.068, 5 + this.luck() * 12, tone(r * (0.8 + this.luck() * 0.5)));
    this.rect(Math.min(at(-0.46), at(-0.33)), 7, long * 0.13, 25, tone(r * 1.15));
    for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) if (this.luck() > 0.3) this.rect(at(-0.44 + i * 0.024), 11 + j * 5, 1.6, 1.6, tone(r, 0.95));
    this.line(at(-0.4), 32, at(-0.4), 44, 1.2, tone(r));
    this.line(at(0.4), 8, at(0.4), 27, 1.1, tone(r));
    this.rect(at(0.4) - 1, 26, 2.2, 2.2, tone(r, 1, 0.5));
    this.rect(at(-0.4) - 1, 43, 2.2, 2.2, tone(r, 1, 0.5));
  }
}

/** Where the lighthouse lamp is, and the red lamps on the tallest towers: degrees from north, and height in pixels. */
export const BEACON = { deg: 24.2, up: 92 } as const;
export const RED_LAMPS: readonly (readonly [deg: number, up: number])[] = [[-37.2, 187], [-29.6, 170], [-46.4, 151], [57, 104], [74, 104], [237.5, 150], [214, 128]];

function northFar(s: Strip) {
  s.land(-90, -2, 26, 0.5);
  s.land(44, 90, 34, 0.5);
  // The middle of the city: towers that rise towards one tall group.
  for (let x = s.x(-72); x < s.x(-9);) {
    const deg = x / DEG - 90;
    const peak = Math.exp(-(((deg + 36) / 13) ** 2)) + 0.32 * Math.exp(-(((deg + 58) / 7) ** 2));
    const [w, h] = [9 + s.luck() * 17, 14 + peak * (44 + s.luck() * 82) + s.luck() * 16];
    s.tower(x, w, h, 0.36 + s.luck() * 0.3, 0.17);
    x += w * (0.75 + s.luck() * 0.6);
  }
  s.tower(s.x(-37.6), 19, 158, 0.42, 0.24);
  s.line(s.x(-37.2), 158, s.x(-37.2), 186, 1.8, tone(0.35));
  s.tower(s.x(-30), 17, 142, 0.5, 0.2);
  s.line(s.x(-29.6), 142, s.x(-29.6), 169, 1.6, tone(0.4));
  s.tower(s.x(-46.8), 18, 128, 0.46, 0.2);
  s.line(s.x(-46.4), 128, s.x(-46.4), 150, 1.5, tone(0.4));
  s.roofs(62, 90, 12, 34, 0.5, 0.12);
}

function northNear(s: Strip) {
  // West shore: the working port, then the old town with its church.
  s.land(-90, -14, 13, 0.4);
  s.roofs(-90, -60, 11, 24, 0.36, 0.1);
  for (const [deg, h, way] of [[-84, 88, 1], [-77.5, 94, 1], [-71, 86, -1], [-64.5, 80, 1]] as const) s.crane(deg, h, 0.28, way);
  s.gasholder(-59.5, 72, 58, 0.34);
  s.chimney(-54.5, 92, 0.32);
  s.chimney(-53.2, 74, 0.32, false);
  s.roofs(-53, -20, 12, 33, 0.38, 0.13);
  s.church(-42.5, 88, 0.3);
  s.church(-26.5, 62, 0.33);
  // A long mole with lamps, and ships at anchor.
  s.shape([[s.x(-20), -SHORE], [s.x(-20), 5], [s.x(-5.4), 3.5], [s.x(-5.2), -SHORE]], tone(0.3));
  for (let deg = -19; deg < -5; deg += 1.5) s.rect(s.x(deg), 5, 1.8, 6, tone(0.3, 0.9));
  s.ship(3.6, 128, 0.36, 1);
  s.ship(13.8, 60, 0.5, -1);
  // The headland, with the lighthouse against the first light.
  s.land(17, 47, 34, 0.26);
  const [x, foot] = [s.x(BEACON.deg), 18];
  s.shape([[x - 7.5, foot], [x + 7.5, foot], [x + 4.6, 82], [x - 4.6, 82]], tone(0.34));
  s.rect(x - 6.6, 82, 13.2, 2.6, tone(0.2));
  s.rect(x - 3.8, 84, 7.6, 10, tone(0.24, 0.85));
  s.shape([[x - 5.2, 94], [x + 5.2, 94], [x, 102]], tone(0.2));
  s.rect(x + 9, 17, 26, 13, tone(0.27));
  s.shape([[x + 7, 30], [x + 37, 30], [x + 22, 39]], tone(0.2));
  s.rect(x + 16, 21, 2.6, 3, tone(0.27, 1));
  // A suspension bridge over the river mouth, and the east shore.
  s.land(76, 90, 18, 0.36);
  s.land(41, 57, 20, 0.34);
  const [a, b, high] = [s.x(57), s.x(74), 100];
  s.line(s.x(47), 27, s.x(84), 27, 3.2, tone(0.34));
  for (const p of [a, b]) {
    for (const dx of [-4, 4]) s.line(p + dx, -SHORE, p + dx * 0.7, high, 2.6, tone(0.32));
    for (const y of [40, 68, 97]) s.line(p - 4, y, p + 4, y, 2.2, tone(0.32));
  }
  const rope = (x1: number, x2: number, up: (t: number) => number) => {
    for (let i = 0; i < 40; i++) {
      const [p, q] = [i / 40, (i + 1) / 40];
      s.line(x1 + (x2 - x1) * p, up(p), x1 + (x2 - x1) * q, up(q), 1.5, tone(0.34));
      s.line(x1 + (x2 - x1) * p, 27, x1 + (x2 - x1) * p, up(p), 0.6, tone(0.4));
    }
  };
  rope(a, b, (t) => 34 + (high - 34) * (2 * t - 1) ** 2);
  rope(s.x(47), a, (t) => 28 + (high - 28) * t ** 1.5);
  rope(b, s.x(84), (t) => 28 + (high - 28) * (1 - t) ** 1.5);
  for (let deg = 47.5; deg < 84; deg += 0.8) s.rect(s.x(deg), 29, 1.7, 2, tone(0.34, 0.95));
  s.roofs(79, 90, 11, 30, 0.36, 0.12);
}

function southFar(s: Strip) {
  s.land(-90, 90, 62, 0.62);
  s.roofs(-90, 90, 14, 40, 0.52, 0.14);
  for (const [from, to, n, high] of [[-86, -48, 13, 74], [18, 40, 11, 118], [46, 70, 15, 138], [74, 90, 9, 66]] as const) {
    for (let i = 0; i < n; i++) s.tower(s.x(from + (to - from) * s.luck()), 11 + s.luck() * 16, high * (0.45 + s.luck() * 0.55), 0.42 + s.luck() * 0.22, 0.17);
  }
  s.chimney(-22, 104, 0.5);
}

function southNear(s: Strip) {
  s.land(-90, 90, 20, 0.36);
  s.roofs(-90, 90, 14, 36, 0.36, 0.11);
  s.church(-34, 84, 0.3);
  s.church(28, 72, 0.3);
  s.gasholder(-64, 84, 60, 0.33);
  s.chimney(-52, 96, 0.3);
  s.chimney(-8, 82, 0.3);
  s.chimney(-6.4, 70, 0.3, false);
  s.chimney(63, 90, 0.3);
  for (const deg of [82, 87]) s.crane(deg, 88, 0.28, -1);
  // Blocks of flats.
  for (const [deg, h] of [[6, 66], [9, 74], [12, 62], [44, 70], [47.5, 78]] as const) {
    s.rect(s.x(deg), -SHORE, 34, h + SHORE, tone(0.34));
    s.windows(s.x(deg), 4, 34, h - 4, 0.34, 0.2, 5);
    s.rect(s.x(deg) + 11, h, 9, 5, tone(0.27));
  }
}

export function skylineTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = ART.width;
  canvas.height = ART.height;
  const ctx = canvas.getContext('2d')!;
  [northFar, northNear, southFar, southNear].forEach((draw, i) => draw(new Strip(ctx, ART.strip * (i + 1), 97 + i * 31)));
  const t = new CanvasTexture(canvas);
  t.colorSpace = NoColorSpace;
  t.anisotropy = 4;
  return t;
}
