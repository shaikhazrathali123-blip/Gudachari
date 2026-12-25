import { expect, it } from 'vitest';
import { CASES } from '@/content';
import { REACH } from '@/game/investigation/reach';
import { TIME_STEP } from '@/game/player/playerSim';
import { LEVELS } from '@/game/world/levels';
import { createGame } from './harness';

/** Walks the real player around the real level, one metre at a time, and returns everywhere they can stand. */
function walkEverywhere(level: keyof typeof LEVELS, southEdge: number) {
  const g = createGame({ crates: false, level });
  const key = (p: { x: number; y: number; z: number }) => `${Math.round(p.x)},${Math.round(p.y * 2)},${Math.round(p.z)}`;
  g.place(...(LEVELS[level].spawn as [number, number, number]));
  const found = new Map([[key(g.sim.position), { ...g.sim.position }]]);
  // Long enough to climb one metre of stairs while crouched.
  const steps = Math.ceil(2 / TIME_STEP);
  for (const from of found.values()) {
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      g.sim.teleport(from.x, from.y, from.z);
      // Steer to the middle of the next square, so small errors do not add up.
      if (Math.round(from.z) + z > southEdge) continue;
      const goal = { x: Math.round(from.x) + x, z: Math.round(from.z) + z };
      let last = Infinity;
      for (let i = 0; i < steps; i++) {
        const dx = goal.x - g.sim.position.x;
        const dz = goal.z - g.sim.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.05) break;
        // Give up early when a wall has stopped all progress.
        if (i % 25 === 0) {
          if (last - d < 0.02) break;
          last = d;
        }
        g.step({ x: dx / d, z: dz / d, sprint: false, crouch: true });
      }
      const k = key(g.sim.position);
      if (g.sim.grounded && !found.has(k)) found.set(k, { ...g.sim.position });
    }
  }
  return [...found.values()];
}

export function checkWalking(level: keyof typeof LEVELS, southEdge = Infinity): void {
  const places = walkEverywhere(level, southEdge);
  const nearest = (x: number, y: number, z: number) =>
    Math.min(...places.map((p) => Math.hypot(p.x - x, p.y + 0.9 - y, p.z - z)));

  it('explored the level', () => expect(places.length).toBeGreaterThan(2000));

  it('never falls through or off the ground', () => expect(Math.min(...places.map((p) => p.y))).toBeGreaterThan(-0.1));

  it.each(Object.entries(CASES).filter(([, c]) => c.mission.level === level))('%s: every clue, person and zone', (_, c) => {
    for (const clue of Object.values(c.clues)) {
      if (clue.position) expect(nearest(...clue.position), clue.id).toBeLessThan(REACH);
    }
    for (const p of Object.values(c.characters)) expect(nearest(p.position[0], 0.9, p.position[2]), p.id).toBeLessThan(REACH);
    for (const [id, z] of Object.entries(c.mission.zones)) {
      const inside = places.some((p) => Math.hypot(p.x - z.x, p.z - z.z) < z.radius && p.y >= (z.minY ?? -1));
      expect(inside, id).toBe(true);
    }
  });
}
