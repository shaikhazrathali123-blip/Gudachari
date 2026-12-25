import RAPIER from '@dimforge/rapier3d-compat';
import { describe, expect, it } from 'vitest';
import { PLAYER } from '@/game/player/playerSim';
import { PARKED, findExit, turned } from '@/game/vehicles/carSim';
import { SPECS, VEHICLES } from '@/game/vehicles/specs';
import { CHAMBER, TUNNEL, heightAt } from '@/game/world/city';
import { STILL, createCar } from './harness';

type Game = ReturnType<typeof createCar>;
const person = new RAPIER.Capsule(PLAYER.standHalfHeight, PLAYER.radius);
/** On the road up the hill, where the slope is close to its steepest. */
const SLOPE = [-287, 595] as const;
const upright = (g: Game) => {
  const q = g.body.rotation();
  return 1 - 2 * (q.x * q.x + q.z * q.z);
};
const exit = (g: Game) => findExit(g.world, person, g.body, g.car.yaw, g.car.spec.chassis.half);
/** True when a person at this place would be inside something. */
const stuck = (g: Game, at: { x: number; y: number; z: number }) =>
  g.world.intersectionWithShape({ x: at.x, y: at.y + PLAYER.standHalfHeight + PLAYER.radius, z: at.z }, { x: 0, y: 0, z: 0, w: 1 }, person) !== null;

describe('on the hill', () => {
  it.each(VEHICLES)('the %s stays where it is parked', (kind) => {
    const g = createCar('city', kind);
    const [x, z] = SLOPE;
    for (const yaw of [0, Math.PI / 2]) {
      g.car.place(x, heightAt(x, z) + 0.3, z, turned(yaw));
      g.drive(2, PARKED);
      const a = g.body.translation();
      g.drive(10, PARKED);
      const b = g.body.translation();
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.03);
    }
  });

  it.each(VEHICLES)('a person steps out of the %s on to the ground, whichever way it faces', (kind) => {
    for (let k = 0; k < 8; k++) {
      const g = createCar('city', kind);
      const [x, z] = SLOPE;
      g.car.place(x, heightAt(x, z) + 0.3, z, turned((k * Math.PI) / 4));
      g.drive(1.5, PARKED);
      const at = exit(g)!;
      expect(at).not.toBeNull();
      expect(stuck(g, at)).toBe(false);
      expect(at.y - heightAt(at.x, at.z)).toBeGreaterThan(0);
      expect(at.y - heightAt(at.x, at.z)).toBeLessThan(0.15);
      g.sim.teleport(at.x, at.y, at.z);
      g.run(2, STILL);
      const p = g.sim.position;
      expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeLessThan(0.3);
      expect(Math.abs(p.y - heightAt(p.x, p.z))).toBeLessThan(0.12);
    }
  });

  it.each(VEHICLES)('the %s is put back on its wheels, on the ground', (kind) => {
    const g = createCar('city', kind);
    const [x, z] = SLOPE;
    g.car.place(x, heightAt(x, z) + 2.4, z, { x: 0, y: 0, z: 1, w: 0 });
    g.drive(9, PARKED);
    const p = g.body.translation();
    expect(upright(g)).toBeGreaterThan(0.93);
    expect(Math.abs(p.y - heightAt(p.x, p.z))).toBeLessThan(0.3);
  });

  it.each(VEHICLES)('the %s can climb to the steepest part from a standstill, even as a wreck', (kind) => {
    const g = createCar('city', kind);
    const [x, z] = SLOPE;
    g.car.damage = 1;
    // Uphill is towards the south-east.
    g.car.place(x, heightAt(x, z) + 0.3, z, turned(Math.PI));
    g.drive(1, PARKED);
    const before = g.body.translation().y;
    g.drive(4, { throttle: 1, steer: 0, handbrake: false });
    expect(g.body.translation().y).toBeGreaterThan(before + 1);
  });
});

describe('in the tunnels', () => {
  it.each(VEHICLES)('a person steps out of the %s on to the tunnel floor', (kind) => {
    const g = createCar('city', kind);
    for (const [x, z, yaw] of [[47.5, 180, 0], [44.8, 180, 0], [CHAMBER.x, CHAMBER.z, 1], [160, 277.5, Math.PI / 2]] as const) {
      g.car.place(x, -TUNNEL.depth + 0.1, z, turned(yaw));
      g.drive(1, PARKED);
      const at = exit(g)!;
      expect(at).not.toBeNull();
      expect(at.y).toBeCloseTo(-TUNNEL.depth + 0.05, 2);
      expect(stuck(g, at)).toBe(false);
    }
  });

  it('a person steps out on the ramp, and not on to the walls beside it', () => {
    for (const x of [45, 47.5, 50]) {
      const g = createCar('city');
      g.car.place(x, -8 * (6 / 52) + 0.3, 66, turned(0));
      g.drive(1, PARKED);
      const at = exit(g)!;
      expect(at.y).toBeLessThan(-0.3);
      expect(Math.abs(at.x - 47.5)).toBeLessThan(TUNNEL.halfWidth);
      expect(stuck(g, at)).toBe(false);
    }
  });

  it('a car on its roof is put back on the tunnel floor', () => {
    const g = createCar('city');
    g.car.place(47.5, -TUNNEL.depth + 1.6, 180, { x: 0, y: 0, z: 1, w: 0 });
    g.drive(6, PARKED);
    expect(upright(g)).toBeGreaterThan(0.95);
    expect(Math.abs(g.body.translation().y + TUNNEL.depth)).toBeLessThan(0.2);
  });
});

describe('boxed in', () => {
  it.each(VEHICLES)('there is no way out of the %s between four walls, and one when a wall goes', (kind) => {
    const g = createCar('city', kind);
    const [w, , l] = SPECS[kind].chassis.half;
    g.car.place(2.5, 0.05, 80, turned(0));
    const wall = (x: number, z: number, hx: number, hz: number) =>
      g.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 1.5, hz).setTranslation(2.5 + x, 1.5, 80 + z));
    wall(-w - 0.6, 0, 0.1, l + 1);
    const right = wall(w + 0.6, 0, 0.1, l + 1);
    wall(0, -l - 0.6, w + 1, 0.1);
    wall(0, l + 0.6, w + 1, 0.1);
    g.drive(0.5, PARKED);
    expect(exit(g)).toBeNull();
    g.world.removeCollider(right, false);
    g.drive(0.1, PARKED);
    expect(exit(g)!.x).toBeGreaterThan(2.5 + w);
  });

  it('never steps up on to something as high as a table', () => {
    const g = createCar('city');
    g.car.place(2.5, 0.05, 80, turned(0));
    g.world.createCollider(RAPIER.ColliderDesc.cuboid(0.6, 0.45, 3).setTranslation(2.5 + 1.6, 0.45, 80));
    g.drive(0.5, PARKED);
    expect(exit(g)!.x).toBeLessThan(2.5);
  });
});
