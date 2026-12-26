import { describe, expect, it } from 'vitest';
import { FASTEST_WALK, KILL_HEIGHT, PLAYER, type PlayerInput, TIME_STEP } from '@/game/player/playerSim';
import { STILL, createGame } from './harness';

const north: PlayerInput = { ...STILL, z: -1 };

describe('walking', () => {
  it.each([
    ['walk', north, PLAYER.walkSpeed],
    ['the fastest chosen walk', { ...north, walkSpeed: FASTEST_WALK }, FASTEST_WALK],
    ['sprint', { ...north, sprint: true, walkSpeed: FASTEST_WALK }, PLAYER.sprintSpeed],
    ['crouch', { ...north, crouch: true }, PLAYER.crouchSpeed],
  ])('%s reaches its speed on flat ground', (_, input, speed) => {
    const g = createGame();
    g.run(1, input);
    expect(g.sim.speed).toBeCloseTo(speed, 1);
    expect(g.sim.grounded).toBe(true);
    expect(Math.abs(g.sim.position.y)).toBeLessThan(0.05);
  });

  it('stops quickly when the key is released', () => {
    const g = createGame();
    g.run(1, { ...north, sprint: true });
    g.run(0.3, STILL);
    expect(g.sim.speed).toBeLessThan(0.01);
  });
});

describe('slopes and stairs', () => {
  it.each([
    ['15 degree ramp', -20, 1.5],
    ['30 degree ramp', -15, 2],
    ['45 degree ramp', -10, 2],
    ['stairs', 4, 2.16],
  ])('climbs the %s, then comes back down', (_, x, top) => {
    const g = createGame();
    g.place(x, 0.05, -4);
    let highest = 0;
    for (let i = 0; i < 300; i++) {
      g.step(north);
      highest = Math.max(highest, g.sim.position.y);
    }
    expect(highest).toBeCloseTo(top, 1);
    g.place(x, top + 0.05, -4 - 2 - top / Math.tan(x === -20 ? 0.2618 : 0.8) - 0.6);
    g.run(6, { ...STILL, z: 1 });
    expect(g.sim.position.y).toBeLessThan(0.05);
  });

  it.each([
    ['crouched', { ...north, crouch: true }],
    ['with a half-pushed stick', { ...STILL, z: -0.5 }],
    ['crouched with a half-pushed stick', { ...STILL, z: -0.5, crouch: true }],
  ])('climbs the stairs %s', (_, input) => {
    const g = createGame();
    g.place(4, 0.05, -5);
    let highest = 0;
    for (let i = 0; i < 12 * 60; i++) {
      g.step(input);
      highest = Math.max(highest, g.sim.position.y);
    }
    expect(highest).toBeCloseTo(2.16, 1);
  });

  it('cannot climb the 60 degree ramp', () => {
    const g = createGame();
    g.place(-5, 0.05, -4);
    g.run(5, { ...north, sprint: true });
    expect(g.sim.position.y).toBeLessThan(0.6);
  });

  it('stands still on a slope without sliding', () => {
    const g = createGame();
    g.place(-15, 0.05, -4);
    g.run(2, north);
    const { x, y, z } = g.sim.position;
    expect(y).toBeGreaterThan(0.5);
    g.run(0.3, STILL);
    const before = { ...g.sim.position };
    g.run(3, STILL);
    expect(Math.hypot(g.sim.position.x - before.x, g.sim.position.y - before.y, g.sim.position.z - before.z)).toBeLessThan(0.02);
    expect(Number.isFinite(x + z)).toBe(true);
  });
});

describe('tight places', () => {
  it('walks through the doorway', () => {
    const g = createGame();
    g.place(16, 0.05, -4);
    g.run(3, north);
    expect(g.sim.position.z).toBeLessThan(-8);
  });

  it('walks through the tight gap', () => {
    const g = createGame();
    g.place(22, 0.05, 9);
    g.run(5, north);
    expect(g.sim.position.z).toBeLessThan(1);
  });

  it('needs to crouch for the tunnel, and cannot stand up inside it', () => {
    const g = createGame();
    g.place(16, 0.05, 9);
    g.run(3, north);
    expect(g.sim.position.z).toBeGreaterThan(7.4);

    g.run(3, { ...north, crouch: true });
    expect(g.sim.position.z).toBeLessThan(6);
    expect(g.sim.position.z).toBeGreaterThan(3);
    g.run(0.5, STILL);
    expect(g.sim.crouching).toBe(true);

    g.run(6, north);
    expect(g.sim.position.z).toBeLessThan(2);
    expect(g.sim.crouching).toBe(false);
  });

  it('pushes crates', () => {
    const g = createGame();
    g.place(-7, 0.05, 7);
    g.run(3, { ...north, sprint: true });
    expect(g.sim.position.z).toBeLessThan(4.6);
  });

  it('falls off a platform and lands', () => {
    const g = createGame();
    g.place(4, 2.2, -11);
    g.run(4, { ...STILL, x: 1 });
    expect(g.sim.grounded).toBe(true);
    expect(g.sim.position.y).toBeLessThan(0.05);
  });

  it('returns to the start if it ever leaves the level', () => {
    const g = createGame();
    g.sim.teleport(0, KILL_HEIGHT + 0.1, 50);
    g.run(1, STILL);
    expect(g.sim.position.z).toBeCloseTo(8, 1);
  });
});

describe('frame rate', () => {
  /** Plays the same 6 seconds of input at a given frame rate, stepping physics as the game does. */
  function play(fps: number) {
    const g = createGame();
    let accumulator = 0;
    for (let frame = 0; frame < fps * 6; frame++) {
      const time = frame / fps;
      const input: PlayerInput =
        time < 2 ? north : time < 4 ? { ...STILL, x: -1, sprint: true } : { ...STILL, x: 0.6, z: 0.8 };
      accumulator += 1 / fps;
      // The tiny margin stops rounding from delaying a step by a whole frame.
      while (accumulator >= TIME_STEP - 1e-9) {
        g.step(input);
        accumulator -= TIME_STEP;
      }
    }
    return g.sim.position;
  }

  it('gives the same result at 30, 60 and 144 frames a second', () => {
    const base = play(60);
    for (const fps of [30, 144]) {
      const p = play(fps);
      // At most about two physics steps of sprinting apart, after 16 metres of travel.
      expect(Math.hypot(p.x - base.x, p.z - base.z)).toBeLessThan(0.2);
    }
  });
});
