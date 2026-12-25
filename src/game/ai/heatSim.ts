/** The rules of police heat, from 0 to 3. No drawing, physics or stored state in here, so the tests can run a whole chase. */

export type Level = 0 | 1 | 2 | 3;
export type HeatEvent = 'escaped' | 'arrested' | 'down';

/** Radius of the search circle at level 1, in metres. */
export const SEARCH_RADIUS = 60;
/** Seconds out of sight that lose the police, by level. */
export const LOSE_SECONDS: Readonly<Record<Level, number>> = { 0: 0, 1: 0, 2: 20, 3: 40 };
/** Patrol cars sent, by level. */
export const CARS: Readonly<Record<Level, number>> = { 0: 0, 1: 0, 2: 2, 3: 4 };
export const CATCH_RANGE = 5.2;
export const CATCH_SECONDS = 2.5;
/** Slower than this counts as nearly still, in metres a second. */
export const STILL = 1;

export interface Heat {
  level: Level;
  /** Where the player was last seen or reported. Also the middle of the search circle. */
  x: number;
  y: number;
  z: number;
  /** Seconds since the player was last seen. */
  unseen: number;
  /** Seconds spent nearly still beside a police car. */
  held: number;
  /** The vehicle the player was last seen in. */
  vehicle: string | null;
}

export interface Sight {
  x: number;
  y: number;
  z: number;
  /** Either way, in metres a second. */
  speed: number;
  /** The vehicle being driven, or null on foot. */
  vehicle: string | null;
  health: number;
  seen: boolean;
  /** Metres to the nearest police car. */
  nearest: number;
}

export const newHeat = (): Heat => ({ level: 0, x: 0, y: 0, z: 0, unseen: 0, held: 0, vehicle: null });

export function clearHeat(h: Heat): void {
  h.level = 0;
  h.unseen = h.held = 0;
  h.vehicle = null;
}

/** Someone tells the police where the player is. Heat can go up here, but never down. */
export function reportTo(h: Heat, level: Level, x: number, y: number, z: number, vehicle: string | null): void {
  if (level > h.level) h.level = level;
  h.x = x;
  h.y = y;
  h.z = z;
  h.unseen = 0;
  h.vehicle = vehicle;
}

export function stepHeat(h: Heat, now: Sight, dt: number): HeatEvent | null {
  if (now.health <= 0) {
    clearHeat(h);
    return 'down';
  }
  if (h.level === 0) return null;
  if (h.level === 1) {
    if (Math.hypot(now.x - h.x, now.z - h.z) <= SEARCH_RADIUS) return null;
    clearHeat(h);
    return 'escaped';
  }

  h.held = now.nearest <= CATCH_RANGE && now.speed < STILL ? h.held + dt : 0;
  if (h.held >= CATCH_SECONDS) {
    clearHeat(h);
    return 'arrested';
  }
  if (now.seen) {
    reportTo(h, h.level, now.x, now.y, now.z, now.vehicle);
    return null;
  }
  h.unseen += dt;
  const swapped = h.level === 3 && h.vehicle !== null && now.vehicle !== null && now.vehicle !== h.vehicle;
  if (!swapped && h.unseen < LOSE_SECONDS[h.level]) return null;
  clearHeat(h);
  return 'escaped';
}

/** What the screen shows. A plain object, read a few times a second. */
export const heatReadout = {
  /** Metres to the edge of the search circle at level 1, or seconds left out of sight. */
  left: 0,
  seen: false,
  /** `n` goes up with each message. */
  message: { n: 0, text: '' },
};
