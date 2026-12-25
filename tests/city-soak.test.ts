import { describe, expect, it } from 'vitest';
import { turned } from '@/game/vehicles/carSim';
import { CHAMBER, CITY, HOLES, PIER_DECK, TUNNEL, heightAt } from '@/game/world/city';
import { STILL, createCar, seeded } from './harness';

// One world for the whole file.
const g = createCar('city', 'saloon');
const DEEP = -TUNNEL.depth;

type Spot = { x: number; y: number; z: number };
/** Throws when something is below the ground or outside the city. `sink` is how far springs may press it down. */
function checkInside(p: Spot, sink: number, what: string) {
  const where = `${what} at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`;
  const onDeck = p.x > PIER_DECK.x0 && p.x < PIER_DECK.x1 && p.z > PIER_DECK.z0;
  if (!onDeck && (p.x < CITY.x0 || p.x > CITY.x1 || p.z < CITY.z0 || p.z > CITY.z1)) throw new Error(`left the city: ${where}`);
  if (p.y < DEEP - 0.9) throw new Error(`fell out of the tunnels: ${where}`);
  // Anything below the streets has to be on a ramp or in a tunnel.
  const open = HOLES.some((h) => p.x > h.x0 - 1 && p.x < h.x1 + 1 && p.z > h.z0 - 1 && p.z < h.z1 + 1);
  if (p.y > -2 && !open && p.y < heightAt(p.x, p.z) - sink) throw new Error(`under the ground: ${where}`);
}

const STARTS: readonly Spot[] = [
  { x: 0, y: 0, z: 100 }, { x: -190, y: heightAt(-190, 660), z: 660 }, { x: 285, y: 0, z: 200 },
  { x: 47.5, y: 0, z: 54 }, { x: CHAMBER.x, y: DEEP, z: CHAMBER.z }, { x: 95, y: 0, z: 600 },
  { x: -380, y: 0, z: 740 }, { x: -184, y: 0, z: 277.5 },
];

describe('random driving', () => {
  it.each(STARTS.map((s, i) => [i + 1, s] as const))('seed %i: two minutes without falling through or getting out', (seed, start) => {
    const random = seeded(seed);
    g.sim.teleport(0, 0.05, 30);
    g.car.place(start.x, start.y + 0.1, start.z, turned(random() * Math.PI * 2));
    const input = { throttle: 1, steer: 0, handbrake: false };
    let far = 0;
    // Steps since the last new idea.
    let i = 0;
    let still = 0;
    g.drive(120, () => {
      // Back away from walls, as a person would.
      still = Math.abs(g.car.speed) < 0.5 ? still + 1 : 0;
      if (still > 60) {
        Object.assign(input, { throttle: -input.throttle, steer: random() * 2 - 1, handbrake: false });
        still = -60;
        i = 1;
      } else if (i++ % 120 === 0) {
        input.throttle = random() < 0.75 ? 1 : -1;
        input.steer = random() < 0.5 ? 0 : random() * 2 - 1;
        input.handbrake = random() < 0.08;
      }
      return input;
    }, () => {
      const p = g.body.translation();
      checkInside(p, 1.2, 'car');
      far = Math.max(far, Math.hypot(p.x - start.x, p.z - start.z));
    });
    expect(far).toBeGreaterThan(20);
  });
});

describe('random walking', () => {
  it.each(STARTS.map((s, i) => [i + 1, s] as const))('seed %i: two minutes without falling through or getting out', (seed, start) => {
    const random = seeded(seed + 100);
    // The car waits somewhere else.
    g.car.place(190, 0.1, 460, turned(0));
    g.place(start.x, start.y + 0.05, start.z);
    const input = { ...STILL };
    let far = 0;
    for (let i = 0; i < 120 * 60; i++) {
      if (i % 90 === 0) {
        const a = random() * Math.PI * 2;
        Object.assign(input, { x: Math.cos(a), z: Math.sin(a), sprint: random() < 0.7, crouch: random() < 0.15 });
      }
      const before = { ...g.sim.position };
      g.step(input);
      const p = g.sim.position;
      checkInside(p, 0.15, `player, step ${i}`);
      if (Math.hypot(p.x - before.x, p.z - before.z) > 1) throw new Error(`put back at the start from ${before.x}, ${before.y}, ${before.z}`);
      far = Math.max(far, Math.hypot(p.x - start.x, p.z - start.z));
    }
    expect(far).toBeGreaterThan(8);
  });
});
