import { describe, expect, it } from 'vitest';
import { TIME_STEP, type PlayerInput } from '@/game/player/playerSim';
import { HALF_EXTENT } from '@/game/world/testArea';
import { STILL, createGame, seeded } from './harness';

const STARTS = [
  [0, 0.05, 8], [16, 0.05, -9], [4, 2.3, -11], [-15, 2.1, -11], [-17.7, 0.05, 6],
  [22, 0.05, 5], [-6, 0.05, 7], [-7.5, 0.05, -8], [10, 0.05, 5], [-28, 0.05, -28],
] as const;

describe('ten minutes of random play', () => {
  it.each(STARTS.map((start, i) => [i + 1, start] as const))('seed %i: never falls through, gets stuck or sees through walls', (seed, start) => {
    const g = createGame();
    const random = seeded(seed);
    g.place(start[0], start[1], start[2]);
    const input: PlayerInput = { ...STILL };
    const eye = new g.RAPIER.Ball(0.1);

    for (let i = 0; i < 60 / TIME_STEP; i++) {
      if (i % 45 === 0) {
        const angle = random() * Math.PI * 2;
        input.x = Math.cos(angle);
        input.z = Math.sin(angle);
        input.sprint = random() < 0.6;
        input.crouch = random() < 0.25;
      }
      g.step(input);
      g.rig.turn((random() - 0.5) * 0.3, (random() - 0.5) * 0.15);
      g.rig.update(g.sim.position, g.sim.crouching, TIME_STEP);

      const { x, y, z } = g.sim.position;
      expect(y).toBeGreaterThan(-0.1);
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(HALF_EXTENT);
      const wall = g.world.intersectionWithShape(
        g.rig.position, { x: 0, y: 0, z: 0, w: 1 }, eye,
        g.RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, g.body,
      );
      if (wall) throw new Error(`camera inside a wall at step ${i}: player ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`);
    }

    // Wherever that ended, at least one direction must lead out.
    const from = { ...g.sim.position };
    let best = 0;
    for (let d = 0; d < 8; d++) {
      g.sim.teleport(from.x, from.y, from.z);
      g.run(1.5, { x: Math.cos((d * Math.PI) / 4), z: Math.sin((d * Math.PI) / 4), sprint: false, crouch: g.sim.crouching });
      best = Math.max(best, Math.hypot(g.sim.position.x - from.x, g.sim.position.z - from.z));
    }
    expect(best).toBeGreaterThan(1);
  });
});
