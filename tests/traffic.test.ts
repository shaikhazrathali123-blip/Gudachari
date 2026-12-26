import { describe, expect, it } from 'vitest';
import { MAX_TRAFFIC } from '@/game/ai/life';
import { LANE, MIX, STREETS, TrafficSim, hasLights, lightAt } from '@/game/ai/trafficSim';
import { EDGES, NODES, ROAD_HALF } from '@/game/world/city';
import { SPECS, VEHICLES } from '@/game/vehicles/specs';
import { seeded } from './harness';

const DT = 1 / 60;
const FAR = { x: 0, z: 414, yaw: 0 };
const streets = EDGES.filter((e) => !e.under);

function offRoad(x: number, z: number): number {
  return Math.min(...streets.map((e) => {
    const a = NODES[e.a]!;
    const b = NODES[e.b]!;
    const l2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2;
    const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / l2));
    return Math.hypot(x - a.x - t * (b.x - a.x), z - a.z - t * (b.z - a.z));
  }));
}

/** The crossing at the middle of the city, and the ones to its south. */
const MIDDLE = 4 * 9 + 4;
const SOUTH = MIDDLE + 9;

describe('traffic', () => {
  it('mixes every kind of vehicle, the same in each game', () => {
    for (const kind of VEHICLES) expect(MIX.filter((k) => k === kind).length).toBeGreaterThan(1);
    expect(new TrafficSim(seeded(1)).cars.map((c) => c.model)).toEqual(MIX);
    expect(new TrafficSim(seeded(2)).cars.map((c) => c.model)).toEqual(MIX);
  });

  it('never lets both directions through a crossing', () => {
    for (let t = 0; t < 60; t += 0.1) expect([lightAt(MIDDLE, 'x', t), lightAt(MIDDLE, 'z', t)]).toContain('red');
  });

  it('keeps to the right, on the road, apart from each other, and never above the limit', () => {
    const sim = new TrafficSim(seeded(7));
    let most = 0;
    let turns = 0;
    let travelled = 0;
    const legs = sim.cars.map(() => -1);
    for (let i = 0; i < 60 * 240; i++) {
      sim.step(DT, FAR);
      const live = sim.cars.filter((c) => c.active);
      most = Math.max(most, live.length);
      for (const c of live) {
        travelled += c.speed * DT;
        if (legs[c.index] !== c.from) turns++;
        legs[c.index] = c.from;
        if (i % 20) continue;
        // The corners and the middle of each side of the body stay inside the kerbs.
        const [hx, hz] = [-Math.sin(c.yaw), -Math.cos(c.yaw)];
        const [w, , l] = SPECS[c.model].chassis.half;
        for (const along of [-l, 0, l]) {
          for (const side of [-w, w]) expect(offRoad(c.x + hx * along - hz * side, c.z + hz * along + hx * side)).toBeLessThan(ROAD_HALF);
        }
        if (c.s < c.lane) {
          const a = NODES[c.from]!;
          expect((c.x - a.x) * -c.fz + (c.z - a.z) * c.fx).toBeCloseTo(LANE, 3);
        }
        for (const o of live) if (o.index > c.index) expect(Math.hypot(o.x - c.x, o.z - c.z), `${c.id} ${o.id} at ${i}`).toBeGreaterThan(2.6);
      }
    }
    expect(most).toBeGreaterThan(8);
    expect(most).toBeLessThanOrEqual(MAX_TRAFFIC);
    expect(turns).toBeGreaterThan(40);
    expect(travelled).toBeGreaterThan(4000);
  });

  it('stops at red and goes on green', () => {
    expect(hasLights(MIDDLE)).toBe(true);
    const sim = new TrafficSim(seeded(3));
    while (lightAt(MIDDLE, 'z', sim.time) !== 'red') sim.time += 0.1;
    const car = sim.cars[0]!;
    sim.place(car, SOUTH, MIDDLE, 50);
    let waited = 0;
    for (let i = 0; i < 60 * 20 && !car.entered; i++) {
      sim.step(DT, FAR);
      if (lightAt(MIDDLE, 'z', sim.time) === 'red') expect(car.s).toBeLessThanOrEqual(car.lane);
      if (car.speed < 0.1) waited += DT;
    }
    expect(waited).toBeGreaterThan(1);
    expect(car.entered).toBe(true);
  });

  it('stops for someone standing in the road, and the car behind stops too', () => {
    const sim = new TrafficSim(seeded(5));
    // A saloon with a van behind it.
    const [a, b] = [sim.cars[0]!, sim.cars[1]!];
    const apart = SPECS[a.model].chassis.half[2] + SPECS[b.model].chassis.half[2];
    sim.place(a, SOUTH, MIDDLE, 20);
    sim.place(b, SOUTH, MIDDLE, 8);
    const x = a.x;
    const z = a.z - 30;
    for (let i = 0; i < 60 * 15; i++) {
      sim.obstacles.count = 0;
      sim.obstacles.add(x, 0, z, 0.5);
      sim.step(DT, FAR);
      expect(a.z - z).toBeGreaterThan(2.9);
      expect(b.z - a.z).toBeGreaterThan(apart + 0.5);
    }
    expect(a.speed).toBe(0);
    expect(a.z - z).toBeLessThan(7);
    expect(b.speed).toBe(0);
  });

  it('appears out of close view, and is taken away when far behind', () => {
    const sim = new TrafficSim(seeded(9));
    const placed = sim.cars.map(() => 0);
    for (let i = 0; i < 60 * 60; i++) {
      const viewer = { x: 0, z: 100 + i * 0.15, yaw: Math.PI };
      sim.step(DT, viewer);
      for (const c of sim.cars) {
        if (!c.active) continue;
        const away = Math.hypot(c.x - viewer.x, c.z - viewer.z);
        expect(away).toBeLessThan(201);
        if (placed[c.index] !== c.placed) expect(away).toBeGreaterThan(90);
        placed[c.index] = c.placed;
      }
    }
    expect(STREETS.flat().length).toBeGreaterThan(100);
  });
});
