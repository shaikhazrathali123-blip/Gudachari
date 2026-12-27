import { BUILDINGS, CONTAINERS, LANDMARKS, type Rect } from '../world/city';
import type { Mood } from './life';

/** The yard round the Gajuwaka gantry crane. Being seen here is trespassing. Clear of the roads and pavements. */
export const RESTRICTED: Rect = { x0: 301, z0: 155, x1: 364, z1: 218 };

export const GUARD = {
  radius: 0.4,
  sight: 22,
  crouchSight: 10,
  /** Half the width of the sight cone, in radians. */
  halfAngle: 0.85,
  /** Metres at which running is heard. Walking is quieter, crouching is silent. */
  hearRun: 13,
  hearWalk: 3.5,
  walk: 1.4,
  search: 2.2,
  chase: 4.4,
  /** How far outside the yard a guard will follow. */
  leash: 3,
  /** Seconds without sight before an alert guard stops chasing. */
  giveUp: 6,
  reach: 1.5,
  /** Health taken each second at close range. */
  harm: 8,
} as const;

type Point = readonly [x: number, z: number];

/** Closed loops round the yard and the crane. */
export const ROUTES: readonly (readonly Point[])[] = [
  [[304, 158], [361, 158], [361, 164], [304, 164]],
  [[361, 170], [361, 214], [354, 214], [354, 170]],
  [[350, 214], [304, 214], [304, 208], [350, 208]],
  [[304, 204], [304, 169], [311, 169], [311, 204]],
  [[317, 173], [348, 173], [348, 200], [317, 200]],
];

export interface Seen {
  x: number;
  y: number;
  z: number;
  speed: number;
  crouching: boolean;
}

export interface Noise {
  n: number;
  x: number;
  z: number;
  radius: number;
}

export interface Guard {
  x: number;
  y: number;
  z: number;
  yaw: number;
  mood: Mood;
  /** From 0, nothing wrong, to 1, sure. */
  suspicion: number;
  seeing: boolean;
  /** Last known place of the player. */
  lastX: number;
  lastZ: number;
  /** Seconds since the player was last seen. */
  lost: number;
  hits: number;
  speed: number;
  stop: number;
  heard: number;
  readonly route: readonly Point[];
}

export type LineOfSight = (guard: Guard, player: Seen) => boolean;

export const inRect = (r: Rect, x: number, z: number, room = 0) => x >= r.x0 - room && x <= r.x1 + room && z >= r.z0 - room && z <= r.z1 + room;

/** Floor plans of everything solid near the yard, widened by the size of a guard. */
export const SOLIDS: readonly Rect[] = [...BUILDINGS, ...CONTAINERS, ...LANDMARKS.flatMap((l) => l.parts)]
  .filter((p) => p.y < 2)
  .map((p) => ({ x0: p.x - p.w / 2 - GUARD.radius, x1: p.x + p.w / 2 + GUARD.radius, z0: p.z - p.d / 2 - GUARD.radius, z1: p.z + p.d / 2 + GUARD.radius }))
  .filter((r) => r.x0 < RESTRICTED.x1 + 6 && r.x1 > RESTRICTED.x0 - 6 && r.z0 < RESTRICTED.z1 + 6 && r.z1 > RESTRICTED.z0 - 6);

/** True when the straight line from a to b passes through the rectangle. */
export function crosses(r: Rect, ax: number, az: number, bx: number, bz: number): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  if (dx === 0 && (ax <= r.x0 || ax >= r.x1)) return false;
  if (dz === 0 && (az <= r.z0 || az >= r.z1)) return false;
  const tx0 = dx === 0 ? -Infinity : Math.min((r.x0 - ax) / dx, (r.x1 - ax) / dx);
  const tx1 = dx === 0 ? Infinity : Math.max((r.x0 - ax) / dx, (r.x1 - ax) / dx);
  const tz0 = dz === 0 ? -Infinity : Math.min((r.z0 - az) / dz, (r.z1 - az) / dz);
  const tz1 = dz === 0 ? Infinity : Math.max((r.z0 - az) / dz, (r.z1 - az) / dz);
  return Math.max(tx0, tz0, 0) < Math.min(tx1, tz1, 1);
}

export function createGuard(index: number): Guard {
  const route = ROUTES[index % ROUTES.length]!;
  const [x, z] = route[0]!;
  return { x, y: 0, z, yaw: 0, mood: 'calm', suspicion: 0, seeing: false, lastX: x, lastZ: z, lost: 0, hits: 0, speed: 0, stop: 1, heard: 0, route };
}

export const isActive = (g: Guard) => g.mood === 'calm' || g.mood === 'suspicious' || g.mood === 'alert';

export function canSee(g: Guard, p: Seen, clear: LineOfSight): boolean {
  const dx = p.x - g.x;
  const dz = p.z - g.z;
  const d = Math.hypot(dx, dz);
  if (d > (p.crouching ? GUARD.crouchSight : GUARD.sight) || Math.abs(p.y - g.y) > 6) return false;
  if (d > 0.01 && (-Math.sin(g.yaw) * dx - Math.cos(g.yaw) * dz) / d < Math.cos(GUARD.halfAngle)) return false;
  return clear(g, p);
}

export function canHear(g: Guard, p: Seen): boolean {
  if (p.crouching || p.speed < 0.5 || Math.abs(p.y - g.y) > 6) return false;
  return Math.hypot(p.x - g.x, p.z - g.z) < (p.speed > 3.5 ? GUARD.hearRun : GUARD.hearWalk);
}

function notice(g: Guard, x: number, z: number): void {
  g.lastX = x;
  g.lastZ = z;
}

/** Senses and mood. Call 5 to 10 times a second with the time since the last call. */
export function think(g: Guard, p: Seen, noise: Noise, clear: LineOfSight, dt: number): void {
  const fresh = noise.n !== g.heard;
  g.heard = noise.n;
  if (!isActive(g)) {
    g.seeing = false;
    return;
  }
  const wanted = g.mood === 'alert' || inRect(RESTRICTED, p.x, p.z);
  g.seeing = wanted && canSee(g, p, clear);
  if (g.seeing) {
    const near = 1 - Math.hypot(p.x - g.x, p.z - g.z) / GUARD.sight;
    g.suspicion = Math.min(1, g.suspicion + dt * (0.45 + near * 1.6));
    g.lost = 0;
    notice(g, p.x, p.z);
  } else {
    g.lost += dt;
    if (wanted && canHear(g, p)) {
      g.suspicion = Math.max(g.suspicion, 0.6);
      notice(g, p.x, p.z);
    } else if (fresh && Math.hypot(noise.x - g.x, noise.z - g.z) < noise.radius) {
      g.suspicion = Math.max(g.suspicion, 0.6);
      notice(g, noise.x, noise.z);
    } else if (g.mood !== 'alert') g.suspicion = Math.max(0, g.suspicion - dt * 0.07);
  }
  if (g.mood === 'alert') {
    if (g.lost > GUARD.giveUp) {
      g.mood = 'suspicious';
      g.suspicion = 0.7;
    }
  } else if (g.suspicion >= 1) g.mood = 'alert';
  else if (g.suspicion >= 0.35) g.mood = 'suspicious';
  else if (g.suspicion <= 0.05) g.mood = 'calm';
}

/** Hit or shoved: he knows exactly who did it. */
export function provoke(g: Guard, x: number, z: number): void {
  if (!isActive(g)) return;
  g.mood = 'alert';
  g.suspicion = 1;
  g.lost = 0;
  notice(g, x, z);
}

const way = { x: 0, z: 0 };

/** Where to head now to reach a place: straight there, or round the corner of whatever is in between. */
function steer(g: Guard, tx: number, tz: number): void {
  way.x = tx;
  way.z = tz;
  let nearest = Infinity;
  for (const r of SOLIDS) {
    if (!crosses(r, g.x, g.z, tx, tz)) continue;
    const away = Math.hypot((r.x0 + r.x1) / 2 - g.x, (r.z0 + r.z1) / 2 - g.z);
    if (away > nearest) continue;
    nearest = away;
    let best = Infinity;
    for (let k = 0; k < 4; k++) {
      const cx = k & 1 ? r.x1 + 0.3 : r.x0 - 0.3;
      const cz = k & 2 ? r.z1 + 0.3 : r.z0 - 0.3;
      // A corner that does not open the way is only a step towards one that does.
      const blocked = crosses(r, cx, cz, tx, tz) ? 100 : 0;
      const cost = Math.hypot(cx - g.x, cz - g.z) + Math.hypot(tx - cx, tz - cz) + blocked;
      if (cost >= best || crosses(r, g.x, g.z, cx, cz)) continue;
      best = cost;
      way.x = cx;
      way.z = cz;
    }
  }
}

/** Keeps a guard inside his area and out of solid things. */
export function settle(g: Guard): void {
  const a = RESTRICTED;
  g.x = Math.min(a.x1 + GUARD.leash, Math.max(a.x0 - GUARD.leash, g.x));
  g.z = Math.min(a.z1 + GUARD.leash, Math.max(a.z0 - GUARD.leash, g.z));
  for (const r of SOLIDS) {
    if (!inRect(r, g.x, g.z)) continue;
    const [w, e, n, s] = [g.x - r.x0, r.x1 - g.x, g.z - r.z0, r.z1 - g.z];
    const least = Math.min(w, e, n, s);
    if (least === w) g.x = r.x0 - 0.01;
    else if (least === e) g.x = r.x1 + 0.01;
    else if (least === n) g.z = r.z0 - 0.01;
    else g.z = r.z1 + 0.01;
  }
}

function turn(g: Guard, yaw: number, dt: number): void {
  const off = Math.atan2(Math.sin(yaw - g.yaw), Math.cos(yaw - g.yaw));
  g.yaw += off * Math.min(1, dt * 7);
}

/** Walking, every frame. */
export function move(g: Guard, dt: number): void {
  g.speed = 0;
  if (!isActive(g)) return;
  const calm = g.mood === 'calm';
  const post = g.route[g.stop]!;
  const a = RESTRICTED;
  // The place may lie past the edge of his area: go as far as he may.
  const tx = calm ? post[0] : Math.min(a.x1 + GUARD.leash, Math.max(a.x0 - GUARD.leash, g.lastX));
  const tz = calm ? post[1] : Math.min(a.z1 + GUARD.leash, Math.max(a.z0 - GUARD.leash, g.lastZ));
  const left = Math.hypot(tx - g.x, tz - g.z);
  if (left < (calm ? 0.3 : 1.1)) {
    if (calm) g.stop = (g.stop + 1) % g.route.length;
    else if (g.seeing) turn(g, Math.atan2(g.x - g.lastX, g.z - g.lastZ), dt);
    else g.yaw += dt * 1.3; // Looks round.
    return;
  }
  steer(g, tx, tz);
  const dx = way.x - g.x;
  const dz = way.z - g.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.001) return;
  g.speed = calm ? GUARD.walk : g.mood === 'alert' ? GUARD.chase : GUARD.search;
  const step = Math.min(d, g.speed * dt);
  g.x += (dx / d) * step;
  g.z += (dz / d) * step;
  turn(g, Math.atan2(-dx, -dz), dt);
  settle(g);
}
