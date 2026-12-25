import { describe, expect, it } from 'vitest';
import { PARKED, turned } from '@/game/vehicles/carSim';
import { VEHICLES } from '@/game/vehicles/specs';
import { heightAt } from '@/game/world/city';
import { createCar } from './harness';

const GO = { throttle: 1, steer: 0, handbrake: false };
const BRAKE = { throttle: -1, steer: 0, handbrake: false };

describe('damage', () => {
  it.each(VEHICLES)('comes from driving the %s into a wall, and it can still be driven', (kind) => {
    const g = createCar('city', kind);
    // Facing the quay wall at the north edge.
    g.car.place(-95, 0.05, 48, turned(0));
    let hit = 0;
    g.drive(8, GO, () => (hit = Math.max(hit, g.car.speed)));
    expect(g.car.damage).toBeGreaterThan(0.1);
    expect(g.car.damage).toBeLessThan(0.7);
    const z = g.body.translation().z;
    g.drive(3, BRAKE);
    expect(g.body.translation().z).toBeGreaterThan(z + 3);
  });

  it('adds up to 1 and no further', () => {
    const g = createCar('city');
    for (let i = 0; i < 20; i++) {
      g.car.place(-95, 0.05, 48, turned(0));
      g.drive(9, GO);
    }
    expect(g.car.damage).toBe(1);
  });

  it.each(VEHICLES)('does not come from ordinary driving in the %s', (kind) => {
    const g = createCar('city', kind);
    g.car.rain = 0;
    // A gentle nudge against the quay wall.
    g.car.place(-95, 0.05, 4, turned(0));
    g.drive(1.5, { throttle: 0.15, steer: 0, handbrake: false });
    expect(g.car.damage).toBe(0);
    // Full speed, a hard stop, a swerve and a handbrake slide.
    g.car.place(2.5, 0.05, 60, turned(Math.PI));
    g.drive(5, GO);
    g.drive(3, BRAKE);
    g.drive(2, GO);
    g.drive(0.4, { throttle: 1, steer: 1, handbrake: false });
    g.drive(0.4, { throttle: 1, steer: -1, handbrake: true });
    g.drive(2, PARKED);
    expect(g.car.damage).toBe(0);
    // Down the ramp into the tunnels.
    g.car.place(47.5, 0.05, 54, turned(Math.PI));
    g.drive(9, () => ({ throttle: g.car.speed < 12 ? 1 : 0, steer: 0, handbrake: false }));
    expect(g.body.translation().y).toBeLessThan(-7);
    expect(g.car.damage).toBe(0);
    // Dropped half a metre on to its wheels, on the flat and on the hill.
    for (const [x, z] of [[2.5, 60], [-285, 600]] as const) {
      g.car.place(x, heightAt(x, z) + 0.6, z, turned(0));
      g.drive(2, PARKED);
      expect(g.car.damage).toBe(0);
    }
  });
});
