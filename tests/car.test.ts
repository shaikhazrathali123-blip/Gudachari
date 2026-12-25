import { describe, expect, it } from 'vitest';
import { Capsule } from '@dimforge/rapier3d-compat';
import { CAR, PARKED, findExit, turned } from '@/game/vehicles/carSim';
import { BOLLARDS, ROAD_LINE, YARD } from '@/game/world/pier9';
import { PLAYER } from '@/game/player/playerSim';
import { createCar } from './harness';

type Game = ReturnType<typeof createCar>;
const GO = { throttle: 1, steer: 0, handbrake: false };
const BRAKE = { throttle: -1, steer: 0, handbrake: false };
const upright = (g: Game) => {
  const q = g.body.rotation();
  return 1 - 2 * (q.x * q.x + q.z * q.z);
};
const person = new Capsule(PLAYER.standHalfHeight, PLAYER.radius);

/** Steers towards a point a few metres further along the road. */
function driver(g: Game, topSpeed = Infinity) {
  return () => {
    const p = g.body.translation();
    let near = 0;
    ROAD_LINE.forEach((r, i) => {
      const n = ROAD_LINE[near]!;
      if (Math.hypot(r.x - p.x, r.z - p.z) < Math.hypot(n.x - p.x, n.z - p.z)) near = i;
    });
    const aim = ROAD_LINE[Math.min(ROAD_LINE.length - 1, near + 6)]!;
    const off = Math.atan2(p.x - aim.x, p.z - aim.z) - g.car.yaw;
    const turn = Math.atan2(Math.sin(off), Math.cos(off));
    return { throttle: g.car.speed < topSpeed ? 1 : 0, steer: Math.max(-1, Math.min(1, -turn * 3)), handbrake: false };
  };
}

describe('driving', () => {
  it('stands still when parked', () => {
    const g = createCar();
    g.drive(1, PARKED);
    const a = { ...g.body.translation() };
    g.drive(5, PARKED);
    const b = g.body.translation();
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.02);
  });

  it('speeds up, keeps to its top speed, then brakes and reverses', () => {
    const g = createCar('test-area');
    g.car.place(28, 0.1, 18, turned(Math.PI / 2));
    g.drive(3, GO);
    expect(g.car.speed).toBeGreaterThan(8);
    expect(g.car.speed).toBeLessThan(CAR.topSpeed + 0.5);
    g.drive(1.6, BRAKE);
    expect(g.car.speed).toBeLessThan(1);
    g.drive(1.5, BRAKE);
    expect(g.car.speed).toBeLessThan(-1);
    expect(g.car.speed).toBeGreaterThan(-CAR.reverseSpeed - 0.5);
  });

  it('turns right for right and left for left', () => {
    for (const steer of [1, -1]) {
      const g = createCar('test-area');
      g.car.place(0, 0.1, 18, turned(-Math.PI / 2));
      const before = g.car.yaw;
      g.drive(1.5, { throttle: 0.5, steer, handbrake: false });
      expect(Math.sign(Math.sin(g.car.yaw - before))).toBe(-steer);
    }
  });

  it('can be driven down the whole road to the yard at full speed without touching a wall', () => {
    const g = createCar();
    const steer = driver(g);
    let arrived = 0;
    let furthest = 0;
    g.drive(25, () => (g.body.translation().z < YARD.south - 4 ? BRAKE : steer()), () => {
      const p = g.body.translation();
      arrived ||= p.z < YARD.south ? 1 : 0;
      if (!arrived) furthest = Math.max(furthest, Math.min(...ROAD_LINE.map((r) => Math.hypot(r.x - p.x, r.z - p.z))));
      expect(upright(g)).toBeGreaterThan(0.95);
      if (arrived && g.car.speed < 0.5) return;
    });
    expect(arrived).toBe(1);
    expect(furthest).toBeLessThan(3.5);
  });

  it('is stopped by the walls and the posts, never leaves the ground and never reaches the water', () => {
    for (const [x, z, yaw] of [[0, 25, 0], [2, 20, 0.05], [-20, 20, 0], [20, 12, 0], [0, 60, 0.7], [0, 60, -0.9]] as const) {
      const g = createCar();
      g.car.place(x, 0.1, z, turned(yaw));
      g.drive(6, GO, () => {
        const p = g.body.translation();
        expect(p.y).toBeGreaterThan(-0.4);
        expect(p.y).toBeLessThan(1);
        expect(p.z).toBeGreaterThan(BOLLARDS[0]!.z);
      });
    }
  });

  it('rights itself after landing on its roof', () => {
    const g = createCar();
    g.car.place(0, 1.6, 20, { x: 0, y: 0, z: 1, w: 0 });
    g.drive(6, PARKED);
    expect(upright(g)).toBeGreaterThan(0.95);
  });
});

describe('getting out', () => {
  it("uses the driver's side when it is free, and the other side when it is not", () => {
    const g = createCar();
    g.car.place(0, 0.05, 20, turned(0));
    g.drive(0.5, PARKED);
    expect(findExit(g.world, person, g.body, g.car.yaw)!.x).toBeGreaterThan(1);
    g.car.place(YARD.halfWidth - 1.6, 0.05, 20, turned(0));
    g.drive(0.5, PARKED);
    expect(findExit(g.world, person, g.body, g.car.yaw)!.x).toBeLessThan(YARD.halfWidth - 2.5);
  });
});
