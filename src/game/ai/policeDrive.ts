import { NODES, heightAt } from '../world/city';
import { type RoutePoint, findRoute, nearestRoad } from '../world/routes';

/** Slower than the coupe (27) and faster than the saloon (17), in metres a second. */
export const POLICE_SPEED = 20;
const CORNER_SPEED = 8;
const TURN_RATE = 2.6;
const CRUMBS = 24;
const CRUMB_GAP = 4;

export interface Patrol {
  readonly id: string;
  active: boolean;
  /** Standing across the road as part of a roadblock. */
  blocking: boolean;
  x: number;
  y: number;
  z: number;
  /** 0 faces north (-Z). */
  yaw: number;
  speed: number;
  /** Heading straight for the player, off the route. */
  direct: boolean;
  route: RoutePoint[];
  next: number;
  /** The way back to the street after cutting across open ground. */
  readonly crumbs: Float32Array;
  crumbCount: number;
}

export const newPatrol = (id: string): Patrol => ({
  id, active: false, blocking: false, x: 0, y: -60, z: 0, yaw: 0, speed: 0, direct: false, route: [], next: 0, crumbs: new Float32Array(CRUMBS * 2), crumbCount: 0,
});

export function place(p: Patrol, x: number, y: number, z: number, yaw: number): void {
  Object.assign(p, { active: true, blocking: false, x, y, z, yaw, speed: 0, direct: false, next: 0, crumbCount: 0 });
  p.route.length = 0;
}

/** Open ground is safe to cross only while there is a way back. */
export const canCut = (p: Patrol) => p.crumbCount < CRUMBS && p.y > -1;

/** A new way by road to a place. Left alone on a ramp, where the nearest road could be the street above. */
export function plan(p: Patrol, to: { x: number; y: number; z: number }): void {
  if (p.crumbCount > 0 && nearestRoad(p).distance < 5) p.crumbCount = 0;
  if (p.crumbCount > 0 || (p.route.length > 0 && p.y > -1.5 && p.y < -0.05)) return;
  p.route = findRoute(p, to);
  p.next = p.route.length > 1 ? 1 : 0;
}

/** Turns and rolls towards a point. A car facing the wrong way slows down to turn. */
function steer(p: Patrol, tx: number, tz: number, limit: number, dt: number): void {
  const dx = tx - p.x;
  const dz = tz - p.z;
  const want = Math.atan2(-dx, -dz);
  const off = Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw));
  p.yaw += Math.sign(off) * Math.min(Math.abs(off), TURN_RATE * dt);
  const goal = Math.abs(off) > 0.5 ? Math.min(limit, 4) : limit;
  p.speed += Math.sign(goal - p.speed) * Math.min(Math.abs(goal - p.speed), (goal > p.speed ? 9 : 22) * dt);
  // Moves along the line to the target, not the nose, so it cannot swing wide into a wall.
  const d = Math.hypot(dx, dz);
  const step = Math.min(d, p.speed * dt);
  if (d > 0.001) {
    p.x += (dx / d) * step;
    p.z += (dz / d) * step;
  }
}

/** One frame of driving. `gap` is the clear distance ahead to another police car. */
export function drive(p: Patrol, player: { x: number; y: number; z: number; speed: number }, gap: number, dt: number): void {
  if (!p.active || p.blocking) {
    p.speed = 0;
    return;
  }
  const brakes = Math.max(0, gap - 6) * 2;
  if (p.direct) {
    const d = Math.hypot(player.x - p.x, player.z - p.z);
    steer(p, player.x, player.z, Math.min(POLICE_SPEED, brakes, Math.max(0, d - 4.6) * 2), dt);
    const last = (p.crumbCount - 1) * 2;
    if (p.crumbCount < CRUMBS && (p.crumbCount === 0 || Math.hypot(p.x - p.crumbs[last]!, p.z - p.crumbs[last + 1]!) > CRUMB_GAP)) {
      p.crumbs[p.crumbCount * 2] = p.x;
      p.crumbs[p.crumbCount * 2 + 1] = p.z;
      p.crumbCount++;
    }
    p.y = heightAt(p.x, p.z);
    return;
  }
  if (p.crumbCount > 0) {
    const i = (p.crumbCount - 1) * 2;
    steer(p, p.crumbs[i]!, p.crumbs[i + 1]!, Math.min(CORNER_SPEED, brakes), dt);
    if (Math.hypot(p.x - p.crumbs[i]!, p.z - p.crumbs[i + 1]!) < 0.5) p.crumbCount--;
    p.y = heightAt(p.x, p.z);
    return;
  }
  const to = p.route[p.next];
  if (!to) {
    p.speed = 0;
    return;
  }
  const left = Math.hypot(to.x - p.x, to.z - p.z);
  const last = p.next === p.route.length - 1;
  steer(p, to.x, to.z, Math.min(POLICE_SPEED, brakes, last ? left * 1.5 : CORNER_SPEED + Math.max(0, left - 4)), dt);
  const from = p.route[p.next - 1] ?? to;
  if (from.y < -0.05 || to.y < -0.05) {
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    p.y = to.y + (from.y - to.y) * (length > 0 ? Math.min(1, left / length) : 0);
  } else p.y = heightAt(p.x, p.z);
  if (!last && left < 1.5) p.next++;
}

/** A crossing on the streets, out of the player's view but not far. `skip` spreads the cars out. */
export function spawnPoint(player: { x: number; z: number }, skip: number): RoutePoint | null {
  let left = skip;
  let found: RoutePoint | null = null;
  for (const n of NODES) {
    const d = Math.hypot(n.x - player.x, n.z - player.z);
    if (n.y < -1 || d < 90 || d > 170 || nearestRoad(n, true).distance > 1) continue;
    found = n;
    if (left-- <= 0) break;
  }
  return found;
}

/** A place on the road ahead for a roadblock, with the direction the player will come from. */
export function blockPoint(player: { x: number; z: number }, dx: number, dz: number): (RoutePoint & { yaw: number }) | null {
  const alongX = Math.abs(dx) > Math.abs(dz);
  const sx = alongX ? Math.sign(dx) : 0;
  const sz = alongX ? 0 : Math.sign(dz);
  let best: (RoutePoint & { yaw: number }) | null = null;
  let nearest = Infinity;
  for (const n of NODES) {
    const ahead = (n.x - player.x) * sx + (n.z - player.z) * sz;
    const aside = Math.abs((n.x - player.x) * sz) + Math.abs((n.z - player.z) * sx);
    if (n.y < -1 || ahead < 100 || ahead > 220 || aside > 12 || ahead > nearest) continue;
    const x = n.x - sx * 14;
    const z = n.z - sz * 14;
    if (nearestRoad({ x, z }, true).distance > 1) continue;
    nearest = ahead;
    best = { x, y: heightAt(x, z), z, yaw: alongX ? 0 : Math.PI / 2 };
  }
  return best;
}
