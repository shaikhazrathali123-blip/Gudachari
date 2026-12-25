import RAPIER from '@dimforge/rapier3d-compat';
import { expect, it } from 'vitest';
import { CAMERA_RADIUS } from '@/game/core/cameraRig';
import { TIME_STEP } from '@/game/player/playerSim';
import { PARKED, turned } from '@/game/vehicles/carSim';
import { SPECS, VEHICLES, type VehicleKind } from '@/game/vehicles/specs';
import { heightAt } from '@/game/world/city';
import { createCar } from './harness';

type Game = ReturnType<typeof createCar>;
const GO = { throttle: 1, steer: 0, handbrake: false };
const eye = new RAPIER.Ball(CAMERA_RADIUS * 0.9);

/** What Player.tsx does each frame at the wheel. */
function film(g: Game, kind: VehicleKind) {
  g.rig.follow(g.body, kind, g.car.speed);
  if (Math.abs(g.car.speed) > 1.5) g.rig.settleBehind(g.car.yaw, 1.2 + Math.abs(g.car.speed) * 0.12, TIME_STEP);
  g.rig.update(g.body.translation(), false, TIME_STEP);
}
const inWall = (g: Game) => g.world.intersectionWithShape(g.rig.position, { x: 0, y: 0, z: 0, w: 1 }, eye, undefined, undefined, undefined, g.body) !== null;

it('sits further behind a van than a saloon, and further back with speed', () => {
  const parked: Record<string, number> = {};
  for (const kind of VEHICLES) {
    const g = createCar('city', kind);
    g.car.place(2.5, 0.05, 90, turned(Math.PI));
    g.rig.yaw = Math.PI;
    g.drive(2, PARKED, () => film(g, kind));
    parked[kind] = g.rig.distance;
    expect(g.rig.distance).toBeCloseTo(SPECS[kind].camera.distance, 1);
    g.drive(8, GO, () => film(g, kind));
    expect(g.rig.distance).toBeGreaterThan(parked[kind]! + 0.5);
    expect(g.rig.distance).toBeLessThan(parked[kind]! + 1.6);
  }
  expect(parked.van).toBeGreaterThan(parked.saloon! + 1);
});

it('still works when only the body is given', () => {
  const g = createCar('city');
  g.rig.follow(g.body);
  for (let i = 0; i < 120; i++) g.rig.update(g.body.translation(), false, TIME_STEP);
  expect(g.rig.distance).toBeCloseTo(SPECS.saloon.camera.distance, 1);
});

it.each(VEHICLES)('moves smoothly over the hill behind the %s, and is never in the ground', (kind) => {
  const g = createCar('city', kind);
  // West to east along the road over the shoulder of the hill.
  g.car.place(-370, heightAt(-370, 598.5) + 0.1, 598.5, turned(-Math.PI / 2));
  g.rig.yaw = -Math.PI / 2;
  g.drive(1, PARKED, () => film(g, kind));
  let last = { ...g.rig.position };
  let lastStep = 0;
  let worst = 0;
  let high = 0;
  g.drive(13, () => {
    const off = (g.body.translation().z - 598.5) * 0.08 + Math.atan2(Math.sin(g.car.yaw + Math.PI / 2), Math.cos(g.car.yaw + Math.PI / 2));
    return { throttle: g.car.speed < 14 ? 1 : 0, steer: Math.max(-1, Math.min(1, off * 2)), handbrake: false };
  }, () => {
    film(g, kind);
    const p = g.rig.position;
    const step = p.y - last.y;
    worst = Math.max(worst, Math.abs(step - lastStep));
    lastStep = step;
    last = { ...p };
    high = Math.max(high, g.body.translation().y);
    expect(inWall(g)).toBe(false);
  });
  expect(high).toBeGreaterThan(8);
  // Metres the camera's height changes from one frame to the next, beyond what it was already doing.
  expect(worst).toBeLessThan(0.03);
});

it.each(VEHICLES)('stays inside the tunnel behind the %s, and keeps its distance', (kind) => {
  const g = createCar('city', kind);
  g.car.place(47.5, 0.05, 53, turned(Math.PI));
  g.rig.yaw = Math.PI;
  g.drive(1, PARKED, () => film(g, kind));
  let closest = Infinity;
  g.drive(14, () => ({ throttle: g.car.speed < 11 && g.body.translation().z < 240 ? 1 : 0, steer: 0, handbrake: g.body.translation().z > 255 }), () => {
    film(g, kind);
    closest = Math.min(closest, g.rig.distance);
    expect(inWall(g)).toBe(false);
  });
  expect(g.body.translation().y).toBeLessThan(-7);
  expect(closest).toBeGreaterThan(3.5);
});
