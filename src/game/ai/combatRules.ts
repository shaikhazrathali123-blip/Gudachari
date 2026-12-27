import type { LifeAction, LifePerson } from './life';

export const SHOVE_REACH = 1.6;
export const SHOVE_PUSH = 1.5;
export const ARREST_REACH = 1.8;
export const FIRE_RANGE = 40;
export const FIRE_NOISE = 60;
export const COOLDOWN: Record<LifeAction, number> = { shove: 0.8, arrest: 0.4, fire: 0.5 };
/** Cosine of half the front arc: 60 degrees to each side. */
const ARC = 0.5;
/** How far from the line of fire a person can stand and still be hit. */
const AIM_RADIUS = 0.6;
/** Steepest shot up or down, as height over distance. */
const AIM_SLOPE = 0.6;
export const CHEST = 1.2;

export const OFF_THE_CASE = 'Riya shot an unarmed person. You are off the case.';

export interface Shooter {
  /** Feet. */
  x: number;
  y: number;
  z: number;
  /** 0 faces north (-Z). */
  yaw: number;
}

/** Free distance, up to `max`, from a point along a unit direction before a fixed wall. */
export type Wall = (x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number) => number;

export interface CombatState {
  /** Seconds. When each action can be used again. */
  ready: Record<LifeAction, number>;
}

export interface Result {
  /** False when nothing happened at all, such as during a cooldown. */
  done: boolean;
  target: LifePerson | null;
  /** The least heat this causes. */
  heat: 0 | 1 | 2 | 3;
  ammo: number;
  noise: number;
  note: string | null;
  /** Shove only: how far the target moves. */
  dx: number;
  dz: number;
}

export const newCombat = (): CombatState => ({ ready: { shove: 0, arrest: 0, fire: 0 } });

/** True when no wall stands between the player's chest and the person's. */
function clear(p: Shooter, t: LifePerson, wall: Wall): boolean {
  const dx = t.x - p.x;
  const dy = t.y - p.y;
  const dz = t.z - p.z;
  const d = Math.hypot(dx, dy, dz);
  return d < 0.01 || wall(p.x, p.y + CHEST, p.z, dx / d, dy / d, dz / d, d) >= d - 0.3;
}

function nearestInFront(p: Shooter, people: Iterable<LifePerson>, reach: number, wall: Wall, allowed: (t: LifePerson) => boolean): LifePerson | null {
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  let best: LifePerson | null = null;
  let nearest = reach;
  for (const t of people) {
    const dx = t.x - p.x;
    const dz = t.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > nearest || Math.abs(t.y - p.y) > 1.5 || dx * fx + dz * fz < d * ARC) continue;
    if (!allowed(t) || !clear(p, t, wall)) continue;
    best = t;
    nearest = d;
  }
  return best;
}

/** The first standing person close to the line of fire. Aim is level, and bends up or down to meet them. */
function firstInLine(p: Shooter, people: Iterable<LifePerson>, wall: Wall): LifePerson | null {
  const fx = -Math.sin(p.yaw);
  const fz = -Math.cos(p.yaw);
  let best: LifePerson | null = null;
  let nearest = FIRE_RANGE;
  for (const t of people) {
    if (t.mood === 'down' || t.mood === 'arrested') continue;
    const dx = t.x - p.x;
    const dz = t.z - p.z;
    const along = dx * fx + dz * fz;
    if (along <= 0 || along > nearest || Math.abs(dx * fz - dz * fx) > AIM_RADIUS) continue;
    if (Math.abs(t.y - p.y) > Math.max(1, along * AIM_SLOPE) || !clear(p, t, wall)) continue;
    best = t;
    nearest = along;
  }
  return best;
}

const canArrest = (t: LifePerson): boolean =>
  t.mood === 'down' || (t.kind === 'guard' && t.mood !== 'alert' && t.mood !== 'arrested') || (t.kind === 'pedestrian' && t.mood !== 'fleeing' && t.mood !== 'arrested');

const innocent = (t: LifePerson): boolean => t.kind === 'pedestrian' && !t.armed;

/** Why an action fails the mission, or null when it does not. */
export function missionFailure(action: LifeAction, result: Pick<Result, 'done' | 'target'>): string | null {
  return action === 'fire' && result.done && result.target && !result.target.armed ? OFF_THE_CASE : null;
}

/** Decides what an action does. Changes only the cooldowns. */
export function decide(state: CombatState, action: LifeAction, now: number, p: Shooter, people: Iterable<LifePerson>, ammo: number, wall: Wall): Result {
  const result: Result = { done: false, target: null, heat: 0, ammo, noise: 0, note: null, dx: 0, dz: 0 };
  if (now < state.ready[action]) return result;
  state.ready[action] = now + COOLDOWN[action];
  result.done = true;

  if (action === 'fire') {
    if (ammo <= 0) return { ...result, done: false, note: 'Out of ammunition' };
    const target = firstInLine(p, people, wall);
    const unarmed = target !== null && !target.armed;
    return { ...result, target, ammo: ammo - 1, noise: FIRE_NOISE, heat: target ? 3 : 0, note: unarmed ? OFF_THE_CASE : target ? 'Hit' : null };
  }

  if (action === 'arrest') {
    const target = nearestInFront(p, people, ARREST_REACH, wall, canArrest);
    if (!target) return { ...result, done: false, note: 'Nobody here to arrest' };
    const wrong = innocent(target);
    return { ...result, target, heat: wrong ? 1 : 0, note: wrong ? 'Arrested an innocent person' : 'Arrested' };
  }

  const target = nearestInFront(p, people, SHOVE_REACH, wall, (t) => t.mood !== 'down' && t.mood !== 'arrested');
  if (!target) return result;
  const dx = target.x - p.x;
  const dz = target.z - p.z;
  const d = Math.hypot(dx, dz);
  const ux = d > 0.01 ? dx / d : -Math.sin(p.yaw);
  const uz = d > 0.01 ? dz / d : -Math.cos(p.yaw);
  // Keeps the person on this side of any wall behind them.
  const room = Math.max(0, Math.min(SHOVE_PUSH, wall(target.x, target.y + CHEST, target.z, ux, 0, uz, SHOVE_PUSH + 0.4) - 0.4));
  return { ...result, target, heat: innocent(target) ? 1 : 0, note: 'Shoved', dx: ux * room, dz: uz * room };
}
