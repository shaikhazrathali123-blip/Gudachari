import { describe, expect, it } from 'vitest';
import { type Heat, type Level, type Sight, newHeat, reportTo, stepHeat } from '../src/game/ai/heatSim';
import { blockPoint, drive, newPatrol, place, plan, spawnPoint } from '../src/game/ai/policeDrive';
import { nearestRoad } from '../src/game/world/routes';

const DT = 0.125;
const sight = (over: Partial<Sight> = {}): Sight => ({ x: 0, y: 0, z: 0, speed: 10, vehicle: 'saloon', health: 100, seen: false, nearest: Infinity, ...over });
const at = (level: Level): Heat => {
  const h = newHeat();
  reportTo(h, level, 0, 0, 0, 'saloon');
  return h;
};
function run(h: Heat, now: Sight, seconds: number) {
  for (let t = 0; t < seconds; t += DT) {
    const e = stepHeat(h, now, DT);
    if (e) return e;
  }
  return null;
}

describe('heat', () => {
  it('starts on a report, and reports only raise it', () => {
    const h = at(2);
    reportTo(h, 1, 5, 0, 5, null);
    expect(h.level).toBe(2);
    reportTo(h, 3, 5, 0, 5, null);
    expect(h.level).toBe(3);
  });
  it('level 1 lasts until she leaves the circle', () => {
    const h = at(1);
    expect(run(h, sight({ x: 50 }), 100)).toBeNull();
    expect(run(h, sight({ x: 61 }), 1)).toBe('escaped');
    expect(h.level).toBe(0);
  });
  it.each([[2, 20], [3, 40]] as const)('level %i is lost after %i seconds out of sight, counted again when seen', (level, seconds) => {
    const h = at(level);
    expect(run(h, sight(), seconds - 1)).toBeNull();
    stepHeat(h, sight({ seen: true }), DT);
    expect(h.unseen).toBe(0);
    expect(run(h, sight(), seconds - 1)).toBeNull();
    expect(run(h, sight(), 2)).toBe('escaped');
  });
  it('level 3 is lost by changing vehicle, but only while unseen', () => {
    const h = at(3);
    expect(run(h, sight({ vehicle: 'van', seen: true }), 1)).toBeNull();
    expect(run(h, sight({ vehicle: null }), 1)).toBeNull();
    expect(run(h, sight({ vehicle: 'coupe' }), 1)).toBe('escaped');
    expect(run(at(2), sight({ vehicle: 'coupe' }), 1)).toBeNull();
  });
  it('ends in arrest only when still beside a police car for long enough', () => {
    const h = at(2);
    const caught = sight({ speed: 0, nearest: 4.6, seen: true });
    expect(run(h, caught, 2)).toBeNull();
    stepHeat(h, sight({ seen: true, nearest: 4.6 }), DT);
    expect(run(h, caught, 2)).toBeNull();
    expect(run(h, caught, 1)).toBe('arrested');
    expect(h.level).toBe(0);
  });
  it('ends when health runs out', () => expect(stepHeat(at(1), sight({ health: 0 }), DT)).toBe('down'));
});

describe('police cars', () => {
  const chase = (goal: { x: number; y: number; z: number }, seconds: number) => {
    const c = newPatrol('p');
    const from = spawnPoint(goal, 0)!;
    place(c, from.x, from.y, from.z, 0);
    let off = 0;
    for (let i = 0; i < seconds * 60; i++) {
      if (i % 30 === 0) plan(c, goal);
      drive(c, { ...goal, speed: 0 }, Infinity, 1 / 60);
      // At the top of a ramp, nearestRoad still measures to the street.
      if (c.y < -1 || c.y > -0.05) off = Math.max(off, nearestRoad(c).distance);
    }
    return { c, off };
  };
  it('reach the last seen place without leaving the road', () => {
    for (const goal of [{ x: 0, y: 0, z: 300 }, { x: -237, y: 0, z: 596 }, { x: 47.5, y: -8, z: 277.5 }]) {
      const { c, off } = chase(goal, 60);
      expect(Math.hypot(c.x - goal.x, c.z - goal.z)).toBeLessThan(5);
      expect(off).toBeLessThan(5);
      if (goal.y < 0) expect(c.y).toBeCloseTo(-8, 0);
    }
  });
  it('finds a roadblock on the road ahead', () => {
    const b = blockPoint({ x: 0, z: 200 }, 0, 1)!;
    expect(b.z).toBeGreaterThan(280);
    expect(Math.abs(b.x)).toBeLessThan(1);
  });
});
