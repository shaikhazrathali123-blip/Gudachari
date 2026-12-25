import { expect, it } from 'vitest';
import { MAX_PEDESTRIANS } from '@/game/ai/life';
import { type Danger, type Pedestrian, PedestrianSim, RECYCLE } from '@/game/ai/pedestrianSim';
import { EDGES, NODES, ROAD_HALF } from '@/game/world/city';

const DT = 1 / 60;
const QUIET = { n: 0, x: 0, y: 0, z: 0, radius: 0 };

function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function crowd(seed = 7, px = 0, pz = 323) {
  const sim = new PedestrianSim(seeded(seed));
  const run = (seconds: number, cars: Danger[] = [], noise = QUIET, each?: () => void) => {
    for (let t = 0; t < seconds; t += DT) {
      sim.update(DT, px, pz, cars, cars.length, noise);
      each?.();
    }
  };
  return { sim, run, active: () => sim.people.filter((p) => p.active) };
}

function toRoad(x: number, z: number): number {
  let best = Infinity;
  for (const e of EDGES) {
    if (e.under) continue;
    const a = NODES[e.a]!;
    const b = NODES[e.b]!;
    const l = (b.x - a.x) ** 2 + (b.z - a.z) ** 2;
    const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / l));
    best = Math.min(best, Math.hypot(x - a.x - t * (b.x - a.x), z - a.z - t * (b.z - a.z)));
  }
  return best;
}

/** Somebody in the middle of a pavement, away from the crossings. */
const midway = (people: Pedestrian[]) => people.find((p) => !p.crossing && p.along > 30 && p.length - p.along > 30)!;

it('keeps people off the roadway except at crossings, and never has too many', () => {
  const { run, active } = crowd();
  let crossed = 0;
  run(120, [], QUIET, () => {
    expect(active().length).toBeLessThanOrEqual(MAX_PEDESTRIANS);
    for (const p of active()) {
      if (p.crossing) crossed++;
      else if (toRoad(p.x, p.z) < ROAD_HALF) throw new Error(`${p.id} is in the road at ${p.x}, ${p.z}`);
    }
  });
  expect(crossed).toBeGreaterThan(0);
  expect(active().length).toBeGreaterThan(10);
});

it('runs away from a loud noise', () => {
  const { run, active } = crowd();
  run(3);
  const p = midway(active());
  const noise = { n: 1, x: p.x + p.ux * 8, y: p.y, z: p.z + p.uz * 8, radius: 20 };
  run(0.3, [], noise);
  expect(p.mood).toBe('fleeing');
  run(3, [], noise);
  expect(Math.hypot(p.x - noise.x, p.z - noise.z)).toBeGreaterThan(17);
});

it('steps out of the way of a fast car on the pavement', () => {
  const { run, active } = crowd();
  run(3);
  const p = midway(active());
  const side = p.outward();
  // Driving up behind them, a little to the road side of the walking line.
  const yaw = Math.atan2(-p.ux, -p.uz);
  const line = { x: p.x + p.uz * side * 0.8, z: p.z - p.ux * side * 0.8 };
  const car: Danger = { x: line.x - p.ux * 25, y: p.y, z: line.z - p.uz * 25, yaw, speed: 14 };
  const [ux, uz] = [p.ux, p.uz];
  const gap = () => Math.abs((p.x - line.x) * -uz + (p.z - line.z) * ux);
  const before = gap();
  run(1.5, [car], QUIET, () => {
    car.x += ux * 14 * DT;
    car.z += uz * 14 * DT;
  });
  expect(p.mood).toBe('fleeing');
  expect(gap()).toBeGreaterThan(before + 0.5);
});

it('recycles people who are far away, and people who were hurt', () => {
  const { sim, run, active } = crowd();
  run(3);
  const hurt = active()[0]!;
  hurt.hurt();
  const { x, z, life } = hurt;
  run(5);
  expect([hurt.mood, hurt.x, hurt.z]).toEqual(['down', x, z]);
  run(95);
  expect(hurt.life).toBeGreaterThan(life);
  for (let t = 0; t < 4; t += DT) sim.update(DT, 285, 141, [], 0, QUIET);
  expect(active().length).toBeGreaterThan(5);
  for (const p of active()) expect(Math.hypot(p.x - 285, p.z - 141)).toBeLessThan(RECYCLE + 2);
});

it('can be pushed and arrested', () => {
  const { run, active } = crowd();
  run(3);
  const p = midway(active());
  const { x, z } = p;
  p.push(p.ux, p.uz);
  expect(Math.hypot(p.x - x, p.z - z)).toBeCloseTo(1, 3);
  p.arrest();
  run(1);
  expect(p.mood).toBe('arrested');
});
