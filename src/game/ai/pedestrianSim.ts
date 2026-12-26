import { EDGES, LAMPS, NODES, PAVEMENT, ROAD_HALF, heightAt } from '../world/city';
import { type LifePerson, MAX_PEDESTRIANS, type Mood, Ticker } from './life';
import { type Look, newLook, restyle } from './pedestrianLook';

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
/** Room people like to have between their middles, and between them and a lamp post, in metres. */
const ROOM = 0.8;
const LAMP_ROOM = 0.45;
/** How far ahead people look for somebody in their way. */
const LOOK_AHEAD = 5;
/** Lines across the pavement that a person chooses between when somebody is in the way. */
const LINES = 13;
const cost = new Float64Array(LINES);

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
  /** Speed sideways, and in all directions together, which is what the legs follow. */
  slip = 0;
  gait = 0;
  /** From 0 to 1: which part of the pavement this person likes. */
  habit = 0.5;
  /** Fastest walk that does not bump into somebody ahead. */
  cap = Infinity;
  /** Seconds held up by somebody. Below 0, they are not held up by anybody for that long. */
  held = 0;
  /** Set when the player is so close that they step aside faster. */
  hurried = false;
  readonly look: Look = newLook();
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
    this.along = clamp(this.along + dx * this.ux + dz * this.uz, Math.min(0, this.along), this.length);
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
    this.speed = this.slip = this.gait = this.fright = this.out = 0;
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
    const out = this.outward();
    this.side = out * clamp(this.side * out, -STEP_IN, STEP_OUT);
  }

  /** The line this person walks along when nobody is in the way. People keep to the right. */
  lane(): number {
    return this.outward() > 0 ? 0.2 + this.habit * 0.2 : 0.2 - this.habit * 0.2;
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
    this.slip = -this.slip;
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
  /** The player on foot, with the speed worked out from the last decision. */
  private readonly walker = { on: false, x: 0, y: 0, z: 0, vx: 0, vz: 0 };

  constructor(private readonly random: () => number = Math.random, heard = 0, count = MAX_PEDESTRIANS) {
    this.heard = heard;
    this.people = Array.from({ length: Math.min(count, MAX_PEDESTRIANS) }, (_, i) => new Pedestrian(`pedestrian-${i}`));
  }

  /**
   * `cars` may be longer than `carCount`, so that one list can be used again every frame.
   * `py` is the height of the player's feet when on foot, and null when there is no body to step aside for.
   */
  update(
    dt: number, px: number, pz: number,
    cars: readonly Danger[], carCount: number,
    noise: { n: number; x: number; y: number; z: number; radius: number },
    py: number | null = null,
  ): void {
    const passed = this.ticker.ready(dt);
    if (passed > 0) {
      this.follow(px, py, pz, passed);
      const loud = noise.n !== this.heard;
      this.heard = noise.n;
      for (const p of this.people) {
        if (p.active && this.isDone(p, px, pz)) p.active = false;
        if (!p.active) this.spawn(p, px, pz);
        else if (p.mood === 'calm' || p.mood === 'fleeing') {
          if (loud && Math.hypot(p.x - noise.x, p.y - noise.y, p.z - noise.z) < noise.radius) p.scare(noise.x, noise.z, 6 + this.random() * 4);
          p.cap = Infinity;
          p.hurried = false;
          if (!this.watchCars(p, cars, carCount)) this.giveWay(p, passed);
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
      p.habit = this.random();
      if (this.random() < 0.5) p.turnBack();
      p.side = p.sideWanted = p.lane();
      p.place();
      const away = Math.hypot(p.x - px, p.z - pz);
      if (away < SPAWN_NEAR || away > SPAWN_FAR) continue;
      p.active = true;
      p.life++;
      p.mood = 'calm';
      p.pace = 0.95 + this.random() * 0.85;
      p.speed = p.slip = p.gait = p.rest = p.fright = p.out = p.fall = p.held = 0;
      p.cap = Infinity;
      restyle(p.look, this.random);
      p.stride = this.random() * 6;
      p.yaw = Math.atan2(-p.ux, -p.uz);
      return;
    }
  }

  private follow(x: number, y: number | null, z: number, passed: number): void {
    const w = this.walker;
    const vx = (x - w.x) / passed;
    const vz = (z - w.z) / passed;
    // Faster than a sprint means the player was moved, or was not on foot a moment ago.
    const real = w.on && Math.hypot(vx, vz) < 7;
    w.vx = real ? vx : 0;
    w.vz = real ? vz : 0;
    w.on = y !== null;
    w.x = x;
    w.y = y ?? 0;
    w.z = z;
  }

  /** Chooses the best line across the pavement, past other people, the player and lamp posts. */
  private giveWay(p: Pedestrian, passed: number): void {
    const lane = p.lane();
    const low = p.outward() > 0 ? -STEP_IN : -STEP_OUT;
    const gap = (STEP_IN + STEP_OUT) / (LINES - 1);
    for (let k = 0; k < LINES; k++) {
      const line = low + k * gap;
      // A little dearer to the left, so that two people face to face choose different sides.
      cost[k] = Math.abs(line - lane) * 0.4 + Math.abs(line - p.side) * 0.25 + Math.abs(line - p.sideWanted) * 0.15 - line * 0.12;
    }
    let inWay = false;
    for (const o of this.people) {
      if (o === p || !o.active || Math.abs(o.y - p.y) > 2) continue;
      if (this.avoid(p, low, gap, o.x, o.z, o.ux * o.speed, o.uz * o.speed, ROOM)) inWay = true;
    }
    const w = this.walker;
    if (w.on && Math.abs(w.y - p.y) < 2 && this.avoid(p, low, gap, w.x, w.z, w.vx, w.vz, ROOM)) {
      inWay = true;
      p.hurried = Math.hypot(w.x - p.x, w.z - p.z) < 1.5;
    }
    for (const l of LAMPS) {
      if (Math.abs(l.x - p.x) < LOOK_AHEAD && Math.abs(l.z - p.z) < LOOK_AHEAD && this.avoid(p, low, gap, l.x, l.z, 0, 0, LAMP_ROOM)) inWay = true;
    }
    if (!inWay) p.sideWanted = lane;
    else {
      let best = 0;
      for (let k = 1; k < LINES; k++) if (cost[k]! < cost[best]!) best = k;
      p.sideWanted = low + best * gap;
    }
    if (p.held < 0) p.held = Math.min(0, p.held + passed);
    else if (p.cap < 0.3 && p.rest === 0) p.held += passed;
    else p.held = 0;
    if (p.held > 2.5) {
      // No way past, so walk the other way.
      p.turnBack();
      p.held = -2;
    }
  }

  /** Makes the lines that pass too close to something dearer. False when it is not in the way at all. */
  private avoid(p: Pedestrian, low: number, gap: number, x: number, z: number, vx: number, vz: number, room: number): boolean {
    const dx = x - p.x;
    const dz = z - p.z;
    const ahead = dx * p.ux + dz * p.uz;
    if (ahead < -0.7 || ahead > LOOK_AHEAD) return false;
    const across = -dx * p.uz + dz * p.ux;
    const along = vx * p.ux + vz * p.uz;
    const closing = p.speed - along;
    // Somebody ahead who is just as fast is not in the way.
    if (ahead > 1.2 && closing < 0.15 && p.speed > 0.3) return false;
    const time = closing > 0.15 ? clamp(ahead / closing, 0, 2) : 0;
    const line = p.side + across + (-vx * p.uz + vz * p.ux) * time;
    if (line < low - room || line > low + gap * (LINES - 1) + room) return false;
    const weight = 4 * (1 - Math.max(0, ahead) / (LOOK_AHEAD * 1.4));
    for (let k = 0; k < LINES; k++) cost[k]! += Math.max(0, 1 - Math.abs(low + k * gap - line) / room) * weight;
    if (room === ROOM && ahead > 0 && ahead < 1.1 && Math.abs(across) < 0.5) p.cap = Math.min(p.cap, Math.max(0, along));
    return true;
  }

  /** Steps out of the way of a fast car that is about to pass too close. True when there is one. */
  private watchCars(p: Pedestrian, cars: readonly Danger[], count: number): boolean {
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
      return true;
    }
    return false;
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
    const wanted = running ? 3.2 + p.pace : p.rest > 0 ? 0 : p.held < 0 ? p.pace : Math.min(p.pace, p.cap);
    const ease = 1 - Math.exp(-dt * 6);
    p.speed += (wanted - p.speed) * ease;
    p.along += p.speed * dt;
    const quick = running ? 3.5 : p.hurried ? 1.6 : 0.9;
    p.slip += (clamp((p.sideWanted - p.side) * 4, -quick, quick) - p.slip) * (1 - Math.exp(-dt * 10));
    p.side += p.slip * dt;
    p.limitSide();
    p.gait = Math.hypot(p.speed, p.slip);
    if (p.along >= p.length) this.turnCorner(p, cars, count);
    // Now and then somebody stops for a while, but never in the road.
    else if (!running && !p.crossing && p.rest === 0 && this.random() < dt * 0.025) p.rest = 2 + this.random() * 6;
    p.place();
    p.stride = (p.stride + (p.gait * dt * (running ? 2.3 : 3.4)) / (p.look.step * p.look.height)) % (Math.PI * 2);
    // Faces a little towards the side stepped to, but never turns on the spot for it.
    const lean = Math.atan2(p.slip * 0.6, Math.max(1, p.speed));
    const turn = Math.atan2(-p.ux, -p.uz) - lean - p.yaw;
    p.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 8));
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
    // Where they stand, measured from the corner, so that turning does not move them.
    const past = p.along - p.length;
    const offX = p.ux * past - p.uz * p.side;
    const offZ = p.uz * past + p.ux * p.side;
    from.node = node;
    from.sx = sx;
    from.sz = sz;
    if (best < 2) to.node = NEXT[node]![alongX ? (sx > 0 ? 1 : 3) : sz > 0 ? 2 : 0]!;
    to.sx = alongX ? -sx : sx;
    to.sz = alongX ? sz : -sz;
    p.measure();
    p.along = offX * p.ux + offZ * p.uz;
    p.side = -offX * p.uz + offZ * p.ux;
    p.sideWanted = p.lane();
    p.slip = 0;
  }
}
