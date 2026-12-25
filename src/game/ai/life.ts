/** Everyone and everything that moves by itself in the city. Plain data shared by the AI systems, never React state. */

export type Mood = 'calm' | 'suspicious' | 'alert' | 'fleeing' | 'down' | 'arrested';

export interface LifePerson {
  readonly id: string;
  readonly kind: 'pedestrian' | 'guard' | 'officer';
  /** Feet. */
  x: number;
  y: number;
  z: number;
  /** Same meaning as the player's yaw: 0 faces north (-Z). */
  yaw: number;
  mood: Mood;
  armed: boolean;
  /** Pushed by a shove, in metres. */
  push: (dx: number, dz: number) => void;
  hurt: () => void;
  arrest: () => void;
}

export interface LifeCar {
  readonly id: string;
  readonly kind: 'traffic' | 'police';
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
}

export type LifeAction = 'shove' | 'arrest' | 'fire';

export const MAX_PEDESTRIANS = 20;
export const MAX_TRAFFIC = 12;
export const FULL_AMMO = 12;

export const life = {
  people: new Map<string, LifePerson>(),
  cars: new Map<string, LifeCar>(),
  /** The latest loud thing. `n` goes up with each one, so listeners can tell a new one. */
  noise: { n: 0, x: 0, y: 0, z: 0, radius: 0 },
  /** Set by Combat. Called when the player presses a combat key. */
  act: null as ((action: LifeAction) => void) | null,
  /** Set by Police. Raises heat to at least `level`, for example when a guard is sure of what he sees. */
  report: null as ((level: 1 | 2 | 3, x: number, z: number) => void) | null,
  /** Milliseconds spent on AI in the last frame, added up by each system. For the debug panel. */
  aiMs: 0,
  /** Draw sight cones and paths. Follows the F3 panel. */
  debug: false,
};

export function makeNoise(x: number, y: number, z: number, radius: number): void {
  Object.assign(life.noise, { n: life.noise.n + 1, x, y, z, radius });
}

/** Runs something `rate` times a second instead of every frame. Returns the time since the last run, or 0. */
export class Ticker {
  private wait: number;
  constructor(private readonly rate: number, offset = Math.random()) {
    this.wait = offset / rate;
  }
  ready(dt: number): number {
    this.wait += dt;
    if (this.wait < 1 / this.rate) return 0;
    const passed = this.wait;
    this.wait = 0;
    return passed;
  }
}
