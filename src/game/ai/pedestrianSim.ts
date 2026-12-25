import { EDGES, NODES, PAVEMENT, ROAD_HALF, heightAt } from '../world/city';
import { type LifePerson, MAX_PEDESTRIANS, type Mood, Ticker } from './life';

/** From the middle of the road to the line people walk along. Lamps stand at 6.4. */
export const WALK_LINE = 6.9;
export const SPAWN_NEAR = 40;
export const SPAWN_FAR = 90;
export const RECYCLE = 110;
/** How far a person may step off the walking line: towards the road, and towards the walls. */
const STEP_IN = WALK_LINE - ROAD_HALF - 0.35;
const STEP_OUT = PAVEMENT - WALK_LINE - 0.25;
/** Cars slower than this frighten nobody, in metres per second. */
const FAST = 5;
const DECISIONS = 7;

export interface Danger {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
}

/** For each crossing, the crossing reached by going north, east, south and west, or -1. */
const NEXT: readonly (readonly number[])[] = (() => {
  // Ramps and the short roads down to them have no pavement.
  const ramps = new Set(EDGES.filter((e) => e.under).flatMap((e) => [e.a, e.b]));
  const next = NODES.map(() => [-1, -1, -1, -1]);
  for (const { a, b } of EDGES) {
    if (ramps.has(a) || ramps.has(b)) continue;
    const dx = NODES[b]!.x - NODES[a]!.x;
    const dz = NODES[b]!.z - NODES[a]!.z;
    const way = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0;
    next[a]![way] = b;
    next[b]![(way + 2) % 4] = a;
  }
  return next;
})();
const WAYS: readonly number[] = NEXT.flatMap((ways, n) => ways.flatMap((to, w) => (to >= 0 && (w === 1 || w === 2) ? [n * 4 + w] : [])));

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** One corner of a crossing: the node, and which side of it. */
interface Corner {
  node: number;
  sx: number;
  sz: number;
}
const cornerX = (c: Corner) => NODES[c.node]!.x + c.sx * WALK_LINE;
const cornerZ = (c: Corner) => NODES[c.node]!.z + c.sz * WALK_LINE;

export class Pedestrian implements LifePerson {
  readonly kind = 'pedestrian' as const;
  readonly armed = false;
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  mood: Mood = 'calm';
  active = false;
  /** Goes up each time this place in the pool is used for somebody new. */
  life = 0;
  speed = 0;
  stride = 0;
  /** From 0, standing, to 1, lying down. */
  fall = 0;
  crossing = false;

  readonly from: Corner = { node: 0, sx: 1, sz: 1 };
  readonly to: Corner = { node: 0, sx: 1, sz: 1 };
  /** Metres walked along the current stretch, its length and its direction. */
  along = 0;
  length = 1;
  ux = 1;
  uz = 0;
  /** Metres off the walking line, to the right of the direction walked. */
  side = 0;
  sideWanted = 0;
  pace = 1.3;
  /** Seconds left of standing still, of running, and since being hurt or arrested. */
  rest = 0;
  fright = 0;
  out = 0;
  fearX = 0;
  fearZ = 0;

  constructor(readonly id: string) {}

  readonly push = (dx: number, dz: number): void => {
    if (!this.active) return;
    this.along = clamp(this.along + dx * this.ux + dz * this.uz, 0, this.length);
    this.side += -dx * this.uz + dz * this.ux;
    this.limitSide();
    this.place();
  };

  readonly hurt = (): void => {
    if (this.active && this.mood !== 'down') this.stop('down');
  };

  readonly arrest = (): void => {
    if (this.active && this.mood !== 'down') this.stop('arrested');
  };

  private stop(mood: Mood): void {
    this.mood = mood;
    this.speed = this.fright = this.out = 0;
  }

  /** Works out the stretch between the two corners. */
  measure(): void {
    const dx = cornerX(this.to) - cornerX(this.from);
    const dz = cornerZ(this.to) - cornerZ(this.from);
    this.length = Math.hypot(dx, dz);
    this.ux = dx / this.length;
    this.uz = dz / this.length;
    this.crossing = this.from.node === this.to.node;
  }

  place(): void {
    this.x = cornerX(this.from) + this.ux * this.along - this.uz * this.side;
    this.z = cornerZ(this.from) + this.uz * this.along + this.ux * this.side;
    this.y = heightAt(this.x, this.z);
  }

  /** 1 when the walls are on the right of the direction walked, -1 when on the left. */
  outward(): number {
    return -this.uz * this.from.sx + this.ux * this.from.sz > 0 ? 1 : -1;
  }

  limitSide(): void {
    if (this.crossing) this.side = clamp(this.side, -1, 1);
    else {
      const out = this.outward();
      this.side = out * clamp(this.side * out, -STEP_IN, STEP_OUT);
    }
  }

  turnBack(): void {
    const { node, sx, sz } = this.from;
    Object.assign(this.from, this.to);
    this.to.node = node;
    this.to.sx = sx;
    this.to.sz = sz;
    this.along = this.length - this.along;
    this.side = -this.side;
    this.sideWanted = -this.sideWanted;
    this.measure();
  }

  scare(x: number, z: number, seconds: number): void {
    this.fearX = x;
    this.fearZ = z;
    this.fright = Math.max(this.fright, seconds);
    this.mood = 'fleeing';
    this.rest = 0;
    if ((this.x - x) * this.ux + (this.z - z) * this.uz < 0) this.turnBack();
  }
}

export class PedestrianSim {
  readonly people: readonly Pedestrian[];
  private readonly ticker = new Ticker(DECISIONS, 1);
  private heard: number;

  constructor(private readonly random: () => number = Math.random, heard = 0, count = MAX_PEDESTRIANS) {
    this.heard = heard;
    this.people = Array.from({ length: Math.min(count, MAX_PEDESTRIANS) }, (_, i) => new Pedestrian(`pedestrian-${i}`));
  }

  /** `cars` may be longer than `carCount`, so that one list can be used again every frame. */
  update(
    dt: number, px: number, pz: number,
    cars: readonly Danger[], carCount: number,
    noise: { n: number; x: number; y: number; z: number; radius: number },
  ): void {
    if (this.ticker.ready(dt) > 0) {
      const loud = noise.n !== this.heard;
      this.heard = noise.n;
      for (const p of this.people) {
        if (p.active && this.isDone(p, px, pz)) p.active = false;
        if (!p.active) this.spawn(p, px, pz);
        else if (p.mood === 'calm' || p.mood === 'fleeing') {
          if (loud && Math.hypot(p.x - noise.x, p.y - noise.y, p.z - noise.z) < noise.radius) p.scare(noise.x, noise.z, 6 + this.random() * 4);
          this.watchCars(p, cars, carCount);
        }
      }
    }
    for (const p of this.people) if (p.active) this.move(p, dt, cars, carCount);
  }

  private isDone(p: Pedestrian, px: number, pz: number): boolean {
    const away = Math.hypot(p.x - px, p.z - pz);
    return away > RECYCLE || (p.out > 30 && away > SPAWN_NEAR) || p.out > 90;
  }

  private spawn(p: Pedestrian, px: number, pz: number): void {
    for (let tries = 0; tries < 12; tries++) {
      const way = WAYS[Math.floor(this.random() * WAYS.length)]!;
      const node = way >> 2;
      const east = way % 4 === 1;
      const side = this.random() < 0.5 ? 1 : -1;
      const { from, to } = p;
      from.node = node;
      to.node = NEXT[node]![way % 4]!;
      from.sx = east ? 1 : side;
      from.sz = east ? side : 1;
      to.sx = east ? -1 : side;
      to.sz = east ? side : -1;
      p.measure();
      p.along = this.random() * p.length;
      p.side = p.sideWanted = 0;
      if (this.random() < 0.5) p.turnBack();
      p.place();
      const away = Math.hypot(p.x - px, p.z - pz);
      if (away < SPAWN_NEAR || away > SPAWN_FAR) continue;
      p.active = true;
      p.life++;
      p.mood = 'calm';
      p.pace = 1 + this.random() * 0.75;
      p.speed = p.rest = p.fright = p.out = p.fall = 0;
      p.stride = this.random() * 6;
      p.yaw = Math.atan2(-p.ux, -p.uz);
      return;
    }
  }

  /** Steps out of the way of a fast car that is about to pass too close. */
  private watchCars(p: Pedestrian, cars: readonly Danger[], count: number): void {
    p.sideWanted = 0;
    for (let i = 0; i < count; i++) {
      const c = cars[i]!;
      const speed = Math.abs(c.speed);
      if (speed < FAST || Math.abs(c.y - p.y) > 4) continue;
      const way = Math.sign(c.speed);
      const fx = -Math.sin(c.yaw) * way;
      const fz = -Math.cos(c.yaw) * way;
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const ahead = dx * fx + dz * fz;
      const across = dx * -fz + dz * fx;
      if (ahead < -2 || ahead > 6 + speed * 1.6 || Math.abs(across) > 3.4) continue;
      // Away from the car's line, turned into left or right of the way the person walks.
      const s = across >= 0 ? 1 : -1;
      const step = (-fz * s * -p.uz + fx * s * p.ux) * 3;
      if (p.mood !== 'fleeing') p.scare(c.x, c.z, 2.5);
      else p.fright = Math.max(p.fright, 1.5);
      // Scare may have turned them round, which swaps left and right.
      const now = (-fz * s * -p.uz + fx * s * p.ux) * 3;
      p.sideWanted = Math.abs(step) > 0.5 ? now : p.outward() * STEP_OUT;
      return;
    }
  }

  private move(p: Pedestrian, dt: number, cars: readonly Danger[], count: number): void {
    const down = p.mood === 'down';
    p.fall = clamp(p.fall + (down ? dt * 2.5 : 0), 0, 1);
    if (down || p.mood === 'arrested') {
      p.out += dt;
      return;
    }
    if (p.fright > 0) {
      p.fright -= dt;
      if (p.fright <= 0) p.mood = 'calm';
    }
    const running = p.mood === 'fleeing';
    p.rest = Math.max(0, p.rest - dt);
    const wanted = running ? 3.2 + p.pace : p.rest > 0 ? 0 : p.pace;
    p.speed += (wanted - p.speed) * Math.min(1, dt * 6);
    p.along += p.speed * dt;
    const step = (running ? 3.5 : 1) * dt;
    p.side += clamp(p.sideWanted - p.side, -step, step);
    p.limitSide();
    if (p.along >= p.length) this.turnCorner(p, cars, count);
    // Now and then somebody stops for a while, but never in the road.
    else if (!running && !p.crossing && p.rest === 0 && this.random() < dt * 0.025) p.rest = 2 + this.random() * 6;
    p.place();
    p.stride = (p.stride + p.speed * dt * (running ? 2.3 : 3.4)) % (Math.PI * 2);
    const turn = Math.atan2(-p.ux, -p.uz) - p.yaw;
    p.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 8);
  }

  /** At a corner there are up to four ways on: along two pavements, or over two roads. */
  private turnCorner(p: Pedestrian, cars: readonly Danger[], count: number): void {
    const { node, sx, sz } = p.to;
    const at = NODES[node]!;
    let busy = false;
    for (let i = 0; i < count; i++) {
      const c = cars[i]!;
      if (Math.abs(c.speed) > 1.5 && Math.abs(c.y - at.y) < 4 && Math.hypot(c.x - at.x, c.z - at.z) < 12 + Math.abs(c.speed) * 1.5) busy = true;
    }
    let best = -1;
    let bestScore = -Infinity;
    for (let k = 0; k < 4; k++) {
      const alongX = k % 2 === 0;
      const cross = k >= 2;
      const dx = alongX ? (cross ? -sx : sx) : 0;
      const dz = alongX ? 0 : cross ? -sz : sz;
      if (cross ? busy : NEXT[node]![dx ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0]! < 0) continue;
      const back = dx * p.ux + dz * p.uz < -0.5;
      let score = this.random() - (back ? 5 : 0) - (cross ? 0.25 : 0);
      if (p.mood === 'fleeing') score += 3 * Math.sign((p.x - p.fearX) * dx + (p.z - p.fearZ) * dz);
      if (score > bestScore) {
        bestScore = score;
        best = k;
      }
    }
    if (best < 0) {
      // Only roads to cross, and all of them busy: wait at the kerb.
      p.along = p.length;
      p.rest = 0.5;
      return;
    }
    const alongX = best % 2 === 0;
    const { from, to } = p;
    from.node = node;
    from.sx = sx;
    from.sz = sz;
    if (best < 2) to.node = NEXT[node]![alongX ? (sx > 0 ? 1 : 3) : sz > 0 ? 2 : 0]!;
    to.sx = alongX ? -sx : sx;
    to.sz = alongX ? sz : -sz;
    p.along = 0;
    p.side = p.sideWanted = 0;
    p.measure();
  }
}
