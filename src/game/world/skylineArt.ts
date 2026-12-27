import { CanvasTexture, NoColorSpace } from 'three';

/**
 * The city, hills and sea round the harbour of Visakhapatnam, drawn once on a canvas. The hill of Dolphin's Nose is a real
 * shape instead, in Headland.tsx.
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

  /** Storage tanks of the refinery. */
  tanks(deg: number, n: number, r: number) {
    for (let i = 0; i < n; i++) {
      const [x, w, h] = [this.x(deg) + i * 34, 28, 15 + (i % 3) * 3];
      this.rect(x, -SHORE, w, h + SHORE, tone(r * (0.95 + (i % 2) * 0.15)));
      this.shape([[x, h], [x + w, h], [x + w * 0.6, h + 3], [x + w * 0.4, h + 3]], tone(r * 0.8));
      this.rect(x + w * 0.5, h + 2, 2, 2, tone(r, 0.9));
    }
  }

  palm(deg: number, h: number, r: number) {
    const x = this.x(deg);
    this.line(x, -SHORE, x + 2, h, 1.5, tone(r));
    for (let i = 0; i < 9; i++) {
      const a = (i / 8) * Math.PI;
      this.line(x + 2, h, x + 2 + Math.cos(a) * 8, h + Math.sin(a) * 6 - 2.5, 1.5, tone(r));
    }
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

/** Where the lighthouse lamp of Dolphin's Nose is, and the red lamps on masts: degrees from north, and height in pixels. */
export const BEACON = { deg: 58.6, up: 182 } as const;
export const RED_LAMPS: readonly (readonly [deg: number, up: number])[] = [[-66.5, 122], [79.7, 205], [84.3, 222], [89.4, 186], [128, 98], [243, 92]];

function northFar(s: Strip) {
  // The Eastern Ghats: Kailasagiri and Simhachalam stand behind the city.
  s.land(-90, -28, 96, 0.62, 0.6);
  s.land(-62, -8, 58, 0.56, 0.7);
  s.roofs(-90, -20, 12, 34, 0.5, 0.17);
  for (let i = 0; i < 26; i++) s.tower(s.x(-88 + 62 * s.luck()), 11 + s.luck() * 15, 26 + s.luck() * 44, 0.42 + s.luck() * 0.22, 0.2);
  // A mast on Kailasagiri.
  s.line(s.x(-66.5), 84, s.x(-66.5), 121, 1.5, tone(0.4));
  // Ships that wait far out on the sea.
  s.ship(2.5, 74, 0.52, 1);
  s.ship(19, 52, 0.56, -1);
  s.ship(29.5, 60, 0.54, 1);
}

function northNear(s: Strip) {
  // The old town and the beach road.
  s.land(-90, -44, 14, 0.38);
  s.roofs(-90, -46, 12, 30, 0.36, 0.15);
  s.church(-73, 58, 0.32);
  for (let deg = -88; deg < -46; deg += 2.6 + s.luck() * 3) s.palm(deg, 24 + s.luck() * 12, 0.24);
  // The two breakwaters of the outer harbour, with a gap for ships between them.
  const mole = (from: number, to: number) => {
    s.shape([[s.x(from), -SHORE], [s.x(from), 5], [s.x(to), 4], [s.x(to + 0.3), -SHORE]], tone(0.28));
    for (let deg = from; deg < to; deg += 0.35) s.rect(s.x(deg), 3 + s.luck() * 2.5, 5 + s.luck() * 4, 2.5, tone(0.22 + s.luck() * 0.14));
    for (let deg = from + 0.6; deg < to; deg += 2.4) s.rect(s.x(deg), 6, 1.8, 6, tone(0.3, 0.9));
  };
  mole(-13, 13);
  mole(21, 45);
  for (const [deg, green] of [[13, true], [21, false]] as const) {
    s.rect(s.x(deg) - 3, 0, 6, 19, tone(0.3));
    s.rect(s.x(deg) - 2, 19, 4, 4, green ? tone(0.3, 0.3, 1) : tone(0.3, 1));
  }
  s.ship(7, 118, 0.36, 1);
}

function southFar(s: Strip) {
  // Hills all along the inland side.
  s.land(-60, 40, 84, 0.6, 0.6);
  s.land(20, 90, 104, 0.64, 0.6);
  s.roofs(-60, 90, 14, 40, 0.52, 0.17);
  for (let i = 0; i < 44; i++) s.tower(s.x(-20 + 108 * s.luck()), 11 + s.luck() * 16, 28 + s.luck() * 52, 0.42 + s.luck() * 0.22, 0.2);
}

function southNear(s: Strip) {
  s.land(-58, 90, 18, 0.36);
  s.roofs(-56, 90, 14, 36, 0.36, 0.14);
  // The refinery.
  s.tanks(46, 7, 0.34);
  s.chimney(63, 90, 0.3);
  s.chimney(66, 74, 0.3, false);
  s.chimney(-52, 96, 0.3);
  s.tanks(-50, 4, 0.34);
  for (let deg = -56; deg < 88; deg += 3 + s.luck() * 5) s.palm(deg, 26 + s.luck() * 14, 0.24);
  // Blocks of flats.
  for (const [deg, h] of [[6, 66], [9, 74], [12, 62], [30, 70], [33.5, 78]] as const) {
    s.rect(s.x(deg), -SHORE, 34, h + SHORE, tone(0.34));
    s.windows(s.x(deg), 4, 34, h - 4, 0.34, 0.24, 5);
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
