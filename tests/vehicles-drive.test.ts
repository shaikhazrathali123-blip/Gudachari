import { describe, expect, it } from 'vitest';
import { PARKED, turned } from '@/game/vehicles/carSim';
import { SPECS, VEHICLES, type VehicleKind } from '@/game/vehicles/specs';
import { createCar } from './harness';

const GO = { throttle: 1, steer: 0, handbrake: false };
const BRAKE = { throttle: -1, steer: 0, handbrake: false };

/** A vehicle at rest on the long straight road through the middle of the city, facing south. */
function onRoad(kind: VehicleKind, rain = 1) {
  const g = createCar('city', kind);
  g.car.place(2.5, 0.05, 60, turned(Math.PI));
  g.car.rain = rain;
  g.drive(0.5, PARKED);
  return g;
}

function topSpeed(kind: VehicleKind, damage = 0): number {
  const g = onRoad(kind);
  g.car.damage = damage;
  g.drive(20, GO);
  return g.car.speed;
}

describe('the three vehicles', () => {
  it('reach their own top speeds: the coupe fastest, then the saloon, then the van', () => {
    const [saloon, van, coupe] = VEHICLES.map((k) => topSpeed(k)) as [number, number, number];
    expect(coupe).toBeGreaterThan(saloon + 6);
    expect(saloon).toBeGreaterThan(van + 2);
    for (const [kind, speed] of [['saloon', saloon], ['van', van], ['coupe', coupe]] as const) {
      expect(speed).toBeGreaterThan(SPECS[kind].topSpeed * 0.9);
      expect(speed).toBeLessThan(SPECS[kind].topSpeed + 0.5);
    }
  });

  it('are slower when damaged, but a wreck still keeps at least 55% of its speed', () => {
    for (const kind of VEHICLES) {
      const [whole, half, wreck] = [topSpeed(kind), topSpeed(kind, 0.5), topSpeed(kind, 1)];
      expect(half).toBeLessThan(whole * 0.85);
      expect(wreck).toBeLessThan(half * 0.85);
      expect(wreck).toBeGreaterThan(SPECS[kind].topSpeed * 0.54);
    }
  });

  it('stay upright and keep turning in a hard turn at full speed, wet or dry', () => {
    for (const kind of VEHICLES) for (const rain of [0, 1]) {
      const g = createCar('city', kind);
      g.car.rain = rain;
      // The open yard by the pier.
      g.car.place(-30, 0.05, 8, turned(-Math.PI / 2));
      let least = 1;
      g.drive(2.5, { throttle: 1, steer: 1, handbrake: false }, () => {
        const q = g.body.rotation();
        least = Math.min(least, 1 - 2 * (q.x * q.x + q.z * q.z));
      });
      expect(least).toBeGreaterThan(0.95);
    }
  });
});

describe('rain', () => {
  const stopping = (kind: VehicleKind, rain: number) => {
    const g = onRoad(kind, rain);
    while (g.car.speed < 12) g.drive(1 / 60, GO);
    const from = g.body.translation().z;
    while (g.car.speed > 0.7) g.drive(1 / 60, BRAKE);
    return g.body.translation().z - from;
  };
  /** Metres moved sideways in one second of full steering at 12 metres per second. */
  const turning = (kind: VehicleKind, rain: number) => {
    const g = onRoad(kind, rain);
    while (g.car.speed < 12) g.drive(1 / 60, GO);
    const from = g.body.translation().x;
    g.drive(0.9, { throttle: 0.5, steer: -1, handbrake: false });
    return Math.abs(g.body.translation().x - from);
  };

  it.each(VEHICLES)('makes the %s take longer to stop and turn wider', (kind) => {
    const stop = { dry: stopping(kind, 0), wet: stopping(kind, 1) };
    const turn = { dry: turning(kind, 0), wet: turning(kind, 1) };
    expect(stop.wet).toBeGreaterThan(stop.dry * 1.15);
    expect(turn.dry).toBeGreaterThan(turn.wet * 1.08);
  });
});
