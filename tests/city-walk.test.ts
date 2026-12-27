import { beforeAll, describe, expect, it } from 'vitest';
import { BUILDINGS, CHAMBER, HILL, HILL_AREA, PORTALS, TUNNEL, heightAt } from '@/game/world/city';
import { LEVELS } from '@/game/world/levels';
import { STILL, createGame } from './harness';

// One world for the whole file. The tests put the player where they need them.
const g = createGame({ level: 'city', crates: false });
const DEEP = -TUNNEL.depth;

/** Walks straight to each place in turn. Fails if the player stops, falls or leaves the ground for long. */
function walk(places: readonly (readonly [number, number])[], sprint = true) {
  const log = { top: -Infinity, bottom: Infinity, air: 0, rise: 0 };
  let air = 0;
  for (const [x, z] of places) {
    let last = Infinity;
    for (let i = 0; ; i++) {
      const p = { ...g.sim.position };
      const [dx, dz] = [x - p.x, z - p.z];
      const d = Math.hypot(dx, dz);
      if (d < 0.3) break;
      if (i % 60 === 59) {
        if (last - d < 1) throw new Error(`stopped at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}, going to ${x}, ${z}`);
        last = d;
      }
      g.step({ x: dx / d, z: dz / d, sprint, crouch: false });
      const q = g.sim.position;
      // A respawn would show as a jump.
      if (Math.hypot(q.x - p.x, q.z - p.z) > 1) throw new Error(`put back at the start from ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`);
      air = g.sim.grounded ? 0 : air + 1;
      log.air = Math.max(log.air, air);
      log.rise = Math.max(log.rise, Math.abs(q.y - p.y));
      log.top = Math.max(log.top, q.y);
      log.bottom = Math.min(log.bottom, q.y);
    }
  }
  return log;
}

describe('walking in the city', () => {
  it('starts on the ground with room to move every way', () => {
    const [x, y, z] = LEVELS.city.spawn;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      g.place(x, y, z);
      expect(g.sim.grounded).toBe(true);
      expect(Math.abs(g.sim.position.y)).toBeLessThan(0.1);
      g.run(1, { ...STILL, x: dx, z: dz });
      expect((g.sim.position.x - x) * dx + (g.sim.position.z - z) * dz).toBeGreaterThan(1.5);
    }
  });

  it('goes up and over the hill, touching the ground all the way', () => {
    g.place(-190, 0.05, 480);
    // Up the road and past the lamp, across the grass to the foot of the mast, and down the far side.
    const log = walk([[-190, 640], [HILL.x + 12, 643], [HILL.x + 12, 687], [-380, 687], [-380, 500]]);
    expect(log.top).toBeGreaterThan(HILL.height - 1.5);
    expect(log.bottom).toBeGreaterThan(-0.1);
    expect(log.air).toBeLessThan(6);
    expect(log.rise).toBeLessThan(0.1);
  });

  it('steps across the edge of the hill without a jolt', () => {
    for (const [from, to] of [[[-190, 480], [-190, 492]], [[-76, 596], [-88, 596]], [[-85, 687], [-73, 687]]] as const) {
      g.place(from[0], 0.05, from[1]);
      const log = walk([to]);
      expect(log.air).toBeLessThan(3);
      expect(log.rise).toBeLessThan(0.1);
    }
  });
});

describe('seams in the ground', () => {
  /** The real ground under a line, measured with rays every five centimetres. */
  function measure(from: readonly [number, number], to: readonly [number, number], startY: number) {
    const n = Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.05);
    let y = startY;
    let step = 0;
    for (let i = 0; i <= n; i++) {
      const [x, z] = [from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n];
      const hit = g.world.castRay(new g.RAPIER.Ray({ x, y: y + 1, z }, { x: 0, y: -1, z: 0 }), 4, true, undefined, undefined, undefined, g.body);
      if (!hit) throw new Error(`a hole in the ground at ${x}, ${z}`);
      const next = y + 1 - hit.timeOfImpact;
      step = Math.max(step, Math.abs(next - y));
      y = next;
    }
    return { y, step };
  }

  it('are smooth from each street, down the ramp and into the chamber, across the whole width', () => {
    g.place(0, 0.05, 480);
    for (const p of PORTALS) for (const side of [-4, -2, 0, 2, 4]) {
      const at = ([x, z]: readonly [number, number]) => [x + p.dz * side, z + p.dx * side] as const;
      const { y, step } = measure(at(p.road), at(p.dz ? [p.foot[0], CHAMBER.z] : [CHAMBER.x, p.foot[1]]), 0);
      expect(y).toBeCloseTo(DEEP, 3);
      // The ramp itself falls 8 mm in five centimetres.
      expect(step).toBeLessThan(0.012);
    }
  });

  it('are smooth where the hill meets the flat ground', () => {
    const { x1, z0 } = HILL_AREA;
    const lines: (readonly [readonly [number, number], readonly [number, number]])[] = [];
    for (let x = -393; x < x1; x += 7) lines.push([[x, z0 - 2], [x, z0 + 2]]);
    for (let z = z0 + 5; z < 793; z += 7) lines.push([[x1 - 2, z], [x1 + 2, z]]);
    // Buildings stand over some of the edge.
    const open = lines.filter(([a, b]) => !BUILDINGS.some((h) => (
      a[0] < h.x + h.w / 2 && b[0] > h.x - h.w / 2 && a[1] < h.z + h.d / 2 && b[1] > h.z - h.d / 2
    )));
    expect(open.length).toBeGreaterThan(30);
    for (const [a, b] of open) expect(measure(a, b, 0).step, `${a}`).toBeLessThan(0.012);
  });
});

describe('walking through the tunnels', () => {
  beforeAll(() => g.place(...(LEVELS.city.spawn as [number, number, number])));

  it.each(PORTALS.map((_, i) => i))('goes down ramp %i, across the chamber and up the next', (i) => {
    const [a, b] = [PORTALS[i]!, PORTALS[(i + 1) % PORTALS.length]!];
    g.place(a.road[0], 0.05, a.road[1]);
    const down = walk([a.top, a.foot, [CHAMBER.x, CHAMBER.z]]);
    expect(down.bottom).toBeGreaterThan(DEEP - 0.1);
    expect(g.sim.position.y).toBeLessThan(DEEP + 0.1);
    const up = walk([b.foot, b.top, b.road]);
    expect(Math.abs(g.sim.position.y)).toBeLessThan(0.1);
    expect(Math.max(down.air, up.air)).toBeLessThan(6);
    expect(Math.max(down.rise, up.rise)).toBeLessThan(0.1);
  });

  it('keeps walkers beside a ramp from falling in', () => {
    for (const p of PORTALS) {
      const [mx, mz] = [(p.top[0] + p.foot[0]) / 2, (p.top[1] + p.foot[1]) / 2];
      for (const side of [-1, 1]) {
        g.place(mx + p.dz * side * 8, 0.05, mz + p.dx * side * 8);
        g.run(4, { x: -p.dz * side, z: -p.dx * side, sprint: true, crouch: false });
        expect(g.sim.position.y).toBeGreaterThan(heightAt(mx, mz) - 0.1);
        expect(Math.hypot(g.sim.position.x - mx, g.sim.position.z - mz)).toBeGreaterThan(TUNNEL.halfWidth);
      }
    }
  });
});
