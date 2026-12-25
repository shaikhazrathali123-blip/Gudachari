import { expect, it } from 'vitest';
import { TIME_STEP } from '@/game/player/playerSim';
import { STILL, createGame } from './harness';

it.each([15.8, 16, 16.2])('keeps the player in view while walking through the doorway at x = %f', (x) => {
  const g = createGame();
  g.place(x, 0.05, -4);
  let closest = Infinity;
  for (let i = 0; i < 3 / TIME_STEP; i++) {
    g.step({ ...STILL, z: -1 });
    g.rig.update(g.sim.position, false, TIME_STEP);
    closest = Math.min(closest, g.rig.distance);
  }
  expect(g.sim.position.z).toBeLessThan(-8);
  expect(closest).toBeGreaterThan(0.9);
});

it('keeps its distance while walking beside a wall on the right', () => {
  const g = createGame();
  g.place(11.5, 0.05, -10.5);
  g.run(1, { ...STILL, x: 1 });
  for (let i = 0; i < 60; i++) g.rig.update(g.sim.position, false, TIME_STEP);
  expect(g.rig.distance).toBeGreaterThan(2);
});
