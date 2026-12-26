import { readFileSync } from 'node:fs';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { expect, it } from 'vitest';
import { MAX_PEDESTRIANS } from '@/game/ai/life';
import { hipHeight, legReach } from '@/game/ai/pedestrianLook';
import { roundedPost, simplify, umbrella } from '@/game/ai/pedestrianShapes';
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

it('gives people different looks that last until they are recycled', () => {
  const { run, active } = crowd();
  run(3);
  const people = active();
  expect(new Set(people.map((p) => p.look.hair)).size).toBeGreaterThan(3);
  expect(people.some((p) => p.look.umbrella) && people.some((p) => !p.look.umbrella)).toBe(true);
  for (const { look } of people) {
    expect(look.height).toBeGreaterThanOrEqual(0.92);
    expect(look.height).toBeLessThanOrEqual(1.08);
  }
  const before = people.map((p) => ({ life: p.life, look: { ...p.look } }));
  run(20);
  people.forEach((p, i) => { if (p.life === before[i]!.life) expect(p.look).toEqual(before[i]!.look); });
});

it('keeps the lower foot on the ground through the whole stride', () => {
  for (let swing = -0.75; swing <= 0.75; swing += 0.05) {
    for (const width of [0.88, 1.18]) {
      const hip = hipHeight(swing, width);
      const soles = [-1, 1].map((side) => hip - legReach(side, swing, width));
      expect(Math.min(...soles)).toBeCloseTo(0, 9);
      expect(hip).toBeGreaterThan(0.6);
    }
  }
  expect(hipHeight(0, 1)).toBeCloseTo(0.86, 9);
});

it('walks round other people, without jumps and without getting stuck', () => {
  let close = 0;
  let pairs = 0;
  for (const seed of [7, 21, 99]) {
    const { run, active, sim } = crowd(seed);
    const last = sim.people.map(() => ({ x: 0, z: 0, life: -1 }));
    const still = sim.people.map(() => 0);
    run(120, [], QUIET, () => {
      sim.people.forEach((p, i) => {
        const l = last[i]!;
        if (p.active && l.life === p.life) {
          const moved = Math.hypot(p.x - l.x, p.z - l.z);
          if (moved > 0.12) throw new Error(`${p.id} jumped ${moved} m`);
          still[i] = moved < 0.001 ? still[i]! + DT : 0;
          if (still[i]! > 12) throw new Error(`${p.id} is stuck`);
        }
        Object.assign(l, { x: p.x, z: p.z, life: p.active ? p.life : -1 });
      });
      const people = active();
      for (let i = 0; i < people.length; i++) {
        for (let k = 0; k < i; k++) {
          const d = Math.hypot(people[i]!.x - people[k]!.x, people[i]!.z - people[k]!.z);
          if (d < 1.5) pairs++;
          if (d < 0.4) close++;
        }
      }
    });
  }
  expect(pairs).toBeGreaterThan(0);
  expect(close / pairs).toBeLessThan(0.05);
});

it.each([20, 60, 144])('steps aside for the player on foot at %i frames a second', (rate) => {
  const { sim, run, active } = crowd();
  run(3);
  const p = midway(active());
  for (const o of sim.people) if (o !== p) o.active = false;
  p.rest = 0;
  const player = { x: p.x + p.ux * 8, y: p.y, z: p.z + p.uz * 8 };
  const { along, life } = p;
  let nearest = Infinity;
  for (let t = 0; t < 9; t += 1 / rate) {
    sim.update(1 / rate, player.x, player.z, [], 0, QUIET, player.y);
    if (p.rest > 0) p.rest = 0;
    nearest = Math.min(nearest, Math.hypot(p.x - player.x, p.z - player.z));
    expect(toRoad(p.x, p.z)).toBeGreaterThan(ROAD_HALF);
  }
  expect(p.life).toBe(life);
  expect(nearest).toBeGreaterThan(0.55);
  expect(p.along - along).toBeGreaterThan(8.5);
});

it('costs under 100,000 triangles for the usual crowd', () => {
  const { shapes, count } = models();
  const near = count('upper') + count('arm') * 2 + count('thigh') * 2 + count('shin') * 2 + count('hair-bob');
  const post = roundedPost().getIndex()!.count / 3;
  const canopy = umbrella().getIndex()!.count / 3;
  const torso = simplify(shapes('upper', ['coat', 'white']), 0.045).getIndex()!.count / 3;
  const far = torso + post * 13;
  const { sim, active } = crowd();
  let sum = 0;
  let n = 0;
  // The player walks down a street with the camera just behind.
  for (let t = 0; t < 180; t += DT) {
    const z = 323 + t * 1.5;
    sim.update(DT, 6, z, [], 0, QUIET, 0);
    let total = 0;
    for (const p of active()) {
      const d = Math.hypot(p.x - 6, p.z - z);
      total += (d > 35 ? far : near) + (p.look.umbrella ? canopy : 0) + (p.look.hat ? post * 2 : 0);
    }
    sum += total;
    n++;
  }
  expect(far).toBeLessThan(near / 3);
  expect(sum / n).toBeLessThan(100_000);
});

/** The real shapes, read straight from the model file. */
function models() {
  const file = readFileSync('public/assets/models/harbour.glb');
  const size = file.readUInt32LE(12);
  const gltf = JSON.parse(file.subarray(20, 20 + size).toString());
  const read = (i: number): number[] => {
    const a = gltf.accessors[i];
    const v = gltf.bufferViews[a.bufferView];
    const start = 28 + size + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const wide = a.type === 'VEC3' ? 3 : 1;
    return Array.from({ length: a.count * wide }, (_, k) =>
      a.componentType === 5126 ? file.readFloatLE(start + k * 4) : a.componentType === 5125 ? file.readUInt32LE(start + k * 4) : file.readUInt16LE(start + k * 2));
  };
  const primitives = (name: string) => gltf.meshes[gltf.nodes.find((n: { name: string }) => n.name === name).mesh].primitives;
  const count = (name: string): number => primitives(name).reduce((sum: number, p: { indices: number }) => sum + gltf.accessors[p.indices].count / 3, 0);
  const shapes = (name: string, only: string[]) => {
    const parts = primitives(name).filter((p: { material: number }) => only.includes(gltf.materials[p.material].name));
    return mergeGeometries(parts.map((p: { indices: number; attributes: { POSITION: number } }) => {
      const g = new BufferGeometry();
      const position = read(p.attributes.POSITION);
      g.setAttribute('position', new Float32BufferAttribute(position, 3));
      g.setAttribute('color', new Float32BufferAttribute(position.map(() => 1), 3));
      return g.setIndex(read(p.indices));
    }));
  };
  return { shapes, count };
}
