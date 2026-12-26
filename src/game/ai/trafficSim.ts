import { SPECS, type VehicleKind } from '../vehicles/specs';
import { EDGES, NODES, heightAt } from '../world/city';
import { type LifeCar, MAX_TRAFFIC } from './life';

/** Traffic without any drawing or physics. Cars follow lanes from crossing to crossing. */

/** From the middle of the road to the middle of a lane. */
export const LANE = 2.5;
/** How far before the middle of a crossing a lane ends. */
export const STOP = 9;
const CRUISE = 11;
const TURNING = 5;
const ACCEL = 3;
const BRAKE = 9;
/** Braking the drivers plan for, gentler than the most they can do. */
const COMFORT = 4;
const LOOK = 24;
/** Room the drivers keep round their own bodywork. */
const NOSE = 0.1;
const ELBOW = 0.39;
const CYCLE = 20;
const RECYCLE = 200;

/** What each pooled car is, for as long as the game runs. Mostly saloons. */
export const MIX: readonly VehicleKind[] = Array.from(
  { length: MAX_TRAFFIC },
  (_, i) => (['saloon', 'van', 'saloon', 'coupe', 'saloon', 'saloon', 'van', 'coupe', 'saloon', 'saloon', 'van', 'coupe'] as const)[i % 12]!,
);

export type Axis = 'x' | 'z';
export type Light = 'green' | 'amber' | 'red';

/** Street roads only, as the crossings that can be reached from each crossing. */
export const STREETS: readonly (readonly number[])[] = (() => {
  const below = new Set(EDGES.filter((e) => e.under).flatMap((e) => [e.a, e.b]));
  const out: number[][] = NODES.map(() => []);
  for (const { a, b, under } of EDGES) {
    if (under || below.has(a) || below.has(b)) continue;
    out[a]!.push(b);
    out[b]!.push(a);
  }
  return out;
})();
const STARTS = STREETS.flatMap((to, n) => (to.length ? [n] : []));

/** Where three or more streets meet. */
export const hasLights = (node: number): boolean => STREETS[node]!.length > 2;

/** One cycle for a crossing, with a second of red for everyone between the two directions. */
export function lightAt(node: number, axis: Axis, time: number): Light {
  const t = (((time + node * 3.7 + (axis === 'x' ? CYCLE / 2 : 0)) % CYCLE) + CYCLE) % CYCLE;
  return t < 7 ? 'green' : t < 9 ? 'amber' : 'red';
}

export interface Obstacle {
  x: number;
  y: number;
  z: number;
  radius: number;
}

/** Things in the way that are not traffic. Reused every frame, so only the first `count` are real. */
export class Obstacles {
  readonly list: Obstacle[] = Array.from({ length: 64 }, () => ({ x: 0, y: 0, z: 0, radius: 0 }));
  count = 0;
  add(x: number, y: number, z: number, radius: number): void {
    const o = this.list[this.count];
    if (!o) return;
    this.count++;
    o.x = x;
    o.y = y;
    o.z = z;
    o.radius = radius;
  }
}

export interface Viewer {
  x: number;
  z: number;
  /** 0 looks north (-Z). */
  yaw: number;
}

export class TrafficCar implements LifeCar {
  readonly kind = 'traffic';
  readonly id: string;
  readonly model: VehicleKind;
  /** From its middle to its bumper, and to its side, with a little to spare. */
  readonly halfLength: number;
  readonly halfWidth: number;
  /** From its middle to an axle. */
  readonly axle: number;
  x = 0;
  y = -200;
  z = 0;
  yaw = 0;
  pitch = 0;
  speed = 0;
  active = false;
  /** Goes up each time the car is put somewhere new. */
  placed = 0;
  /** Has been let into the crossing ahead. */
  entered = false;
  from = 0;
  to = 0;
  next = 0;
  /** Metres from the start of this leg. A leg is a lane and then the curve through the crossing at its end. */
  s = 0;
  lane = 0;
  total = 0;
  want = 0;
  think = 0;
  stuck = 0;
  /** Travel into and out of the crossing. */
  fx = 0;
  fz = 0;
  gx = 0;
  gz = 0;
  constructor(readonly index: number) {
    this.id = `traffic-${index}`;
    this.model = MIX[index]!;
    const { chassis, wheels } = SPECS[this.model];
    this.halfLength = chassis.half[2] + NOSE;
    this.halfWidth = chassis.half[0] + ELBOW;
    this.axle = (wheels[2][2] - wheels[0][2]) / 2;
  }
  get axis(): Axis {
    return Math.abs(this.fx) > Math.abs(this.fz) ? 'x' : 'z';
  }
  get straight(): boolean {
    return this.fx * this.gx + this.fz * this.gz > 0.9;
  }
  get left(): boolean {
    return !this.straight && this.fx * this.gz - this.fz * this.gx < 0.5;
  }
}

export class TrafficSim {
  readonly cars: readonly TrafficCar[] = Array.from({ length: MAX_TRAFFIC }, (_, i) => new TrafficCar(i));
  readonly obstacles = new Obstacles();
  time = 0;
  private spawnWait = 0;

  constructor(private readonly random: () => number = Math.random) {}

  step(dt: number, viewer: Viewer): void {
    this.time += dt;
    for (const car of this.cars) {
      if (!car.active) continue;
      const away = Math.hypot(car.x - viewer.x, car.z - viewer.z);
      // A jam that lasts is quietly taken away once nobody is near.
      if (away > RECYCLE || (car.stuck > 45 && away > 90)) {
        car.active = false;
        car.y = -200;
        continue;
      }
      car.think -= dt;
      if (car.think <= 0) {
        car.think = 0.12;
        this.decide(car);
      }
      this.move(car, dt);
    }
    this.spawnWait -= dt;
    if (this.spawnWait <= 0) {
      this.spawnWait = 0.2;
      this.spawn(viewer);
    }
  }

  /** Puts a car at a place on a street. */
  place(car: TrafficCar, from: number, to: number, s: number): void {
    car.from = from;
    car.to = to;
    car.next = this.choose(from, to);
    this.measure(car);
    car.s = s;
    car.speed = 0;
    car.want = 0;
    car.stuck = 0;
    car.think = 0;
    car.entered = false;
    car.active = true;
    car.placed++;
    this.locate(car);
  }

  private choose(from: number, at: number): number {
    const ways = STREETS[at]!;
    const others = ways.includes(from) ? ways.length - 1 : ways.length;
    if (others < 1) return from;
    let pick = Math.floor(this.random() * others);
    for (const n of ways) if (n !== from && pick-- === 0) return n;
    return from;
  }

  /** Works out the shape of a leg after its crossings are known. */
  private measure(car: TrafficCar): void {
    const a = NODES[car.from]!;
    const b = NODES[car.to]!;
    const c = NODES[car.next]!;
    const ab = Math.hypot(b.x - a.x, b.z - a.z);
    const bc = Math.hypot(c.x - b.x, c.z - b.z);
    car.fx = (b.x - a.x) / ab;
    car.fz = (b.z - a.z) / ab;
    car.gx = (c.x - b.x) / bc;
    car.gz = (c.z - b.z) / bc;
    car.lane = ab - STOP * 2;
    // Close to the true length of each curve.
    car.total = car.lane + (car.straight ? STOP * 2 : car.left ? 18.9 : 10.6);
  }

  private spawn(viewer: Viewer): void {
    let car: TrafficCar | undefined;
    for (const c of this.cars) if (!c.active) car = c;
    if (!car) return;
    for (let tries = 0; tries < 12; tries++) {
      const from = STARTS[Math.floor(this.random() * STARTS.length)]!;
      const ways = STREETS[from]!;
      const to = ways[Math.floor(this.random() * ways.length)]!;
      const a = NODES[from]!;
      const b = NODES[to]!;
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const s = this.random() * (length - STOP * 2 - 14);
      const t = (s + STOP) / length;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const dx = x - viewer.x;
      const dz = z - viewer.z;
      const away = Math.hypot(dx, dz);
      if (away < 95 || away > 165) continue;
      const ahead = (-Math.sin(viewer.yaw) * dx - Math.cos(viewer.yaw) * dz) / away;
      if (ahead > 0.4 && away < 135) continue;
      if (this.crowded(x, z)) continue;
      this.place(car, from, to, s);
      car.speed = 7;
      return;
    }
  }

  private crowded(x: number, z: number): boolean {
    for (const c of this.cars) if (c.active && Math.hypot(c.x - x, c.z - z) < 20) return true;
    for (let i = 0; i < this.obstacles.count; i++) {
      const o = this.obstacles.list[i]!;
      if (Math.hypot(o.x - x, o.z - z) < 14) return true;
    }
    return false;
  }

  /** Whether a car may drive into the crossing: a green light, nobody crossing its path, and room on the far side. */
  private mayEnter(car: TrafficCar): boolean {
    const lights = hasLights(car.to);
    if (lights && lightAt(car.to, car.axis, this.time) !== 'green') return false;
    for (const o of this.cars) {
      if (!o.active || o === car) continue;
      if (o.from === car.to && o.to === car.next && o.s < 9 && o.speed < 3) return false;
      if (o.to !== car.to || o.from === car.from || !(o.entered || o.s > o.lane)) continue;
      // Oncoming cars can pass each other unless one of them turns left across the other.
      const oncoming = o.fx * car.fx + o.fz * car.fz < -0.9;
      if (!oncoming || o.left || car.left) return false;
    }
    return true;
  }

  private decide(car: TrafficCar): void {
    const toEnd = car.lane - car.s;
    let want = CRUISE;
    if (!car.straight) want = toEnd > 0 ? Math.min(want, Math.sqrt(TURNING ** 2 + 2 * COMFORT * toEnd)) : TURNING;

    if (!car.entered && toEnd < (car.speed * car.speed) / (2 * COMFORT) + 4) {
      if (this.mayEnter(car)) car.entered = true;
      else want = Math.min(want, room(toEnd - 0.6 - Math.max(0, car.halfLength - 2.3)));
    }

    for (const o of this.cars) {
      if (!o.active || o === car) continue;
      let gap = Infinity;
      if (o.from === car.from && o.to === car.to && (o.s > car.s || (o.s === car.s && o.index > car.index))) gap = o.s - car.s;
      else if (o.from === car.to && o.to === car.next) gap = car.total - car.s + o.s;
      if (gap < 60) want = Math.min(want, Math.sqrt(o.speed ** 2 * 0.7 + room(gap - car.halfLength - o.halfLength - 2.2) ** 2));
    }

    const hx = -Math.sin(car.yaw);
    const hz = -Math.cos(car.yaw);
    for (let i = 0; i < this.obstacles.count; i++) {
      const o = this.obstacles.list[i]!;
      if (Math.abs(o.y - car.y) > 3.5) continue;
      const dx = o.x - car.x;
      const dz = o.z - car.z;
      const ahead = dx * hx + dz * hz;
      if (ahead < 0 || ahead > LOOK + o.radius) continue;
      if (Math.abs(dx * hz - dz * hx) > car.halfWidth + Math.min(o.radius, 1.1)) continue;
      want = Math.min(want, room(ahead - car.halfLength - o.radius - 1.6));
    }
    car.want = want < 0.15 ? 0 : want;
  }

  private move(car: TrafficCar, dt: number): void {
    const change = car.want - car.speed;
    car.speed += Math.max(-BRAKE * dt, Math.min(ACCEL * dt, change));
    car.stuck = car.speed < 0.2 ? car.stuck + dt : 0;
    const before = car.s;
    car.s += car.speed * dt;
    if (!car.entered && car.s > car.lane) {
      car.s = Math.max(before, car.lane);
      car.speed = 0;
    }
    if (car.s >= car.total) {
      const s = car.s - car.total;
      const { to, next } = car;
      car.next = this.choose(to, next);
      car.from = to;
      car.to = next;
      this.measure(car);
      car.s = s;
      car.entered = false;
    }
    this.locate(car);
  }

  private locate(car: TrafficCar): void {
    const { fx, fz, gx, gz } = car;
    let hx = fx;
    let hz = fz;
    if (car.s <= car.lane) {
      const a = NODES[car.from]!;
      car.x = a.x + fx * (STOP + car.s) - fz * LANE;
      car.z = a.z + fz * (STOP + car.s) + fx * LANE;
    } else {
      const b = NODES[car.to]!;
      const t = (car.s - car.lane) / (car.total - car.lane);
      const u = 1 - t;
      const x0 = b.x - fx * STOP - fz * LANE;
      const z0 = b.z - fz * STOP + fx * LANE;
      const x2 = b.x + gx * STOP - gz * LANE;
      const z2 = b.z + gz * STOP + gx * LANE;
      // Where the two lanes would meet.
      const x1 = car.straight ? (x0 + x2) / 2 : b.x - fz * LANE - gz * LANE;
      const z1 = car.straight ? (z0 + z2) / 2 : b.z + fx * LANE + gx * LANE;
      car.x = u * u * x0 + 2 * u * t * x1 + t * t * x2;
      car.z = u * u * z0 + 2 * u * t * z1 + t * t * z2;
      hx = u * (x1 - x0) + t * (x2 - x1);
      hz = u * (z1 - z0) + t * (z2 - z1);
      const l = Math.hypot(hx, hz) || 1;
      hx /= l;
      hz /= l;
    }
    car.yaw = Math.atan2(-hx, -hz);
    const front = heightAt(car.x + hx * car.axle, car.z + hz * car.axle);
    const back = heightAt(car.x - hx * car.axle, car.z - hz * car.axle);
    car.y = (front + back) / 2;
    car.pitch = Math.atan2(front - back, car.axle * 2);
  }
}

/** The fastest speed from which a car can stop comfortably in this distance. */
function room(distance: number): number {
  return distance <= 0 ? 0 : Math.sqrt(2 * COMFORT * distance);
}
