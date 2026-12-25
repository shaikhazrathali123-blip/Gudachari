import RAPIER from '@dimforge/rapier3d-compat';
import { Euler, Quaternion } from 'three';
import { CameraRig } from '@/game/core/cameraRig';
import { PLAYER, PlayerSim, type PlayerInput, TIME_STEP } from '@/game/player/playerSim';
import { type CarInput, CarSim, turned } from '@/game/vehicles/carSim';
import { SPECS, type VehicleKind } from '@/game/vehicles/specs';
import { DISTRICT_BOXES, TERRAIN } from '@/game/world/city';
import { LEVELS } from '@/game/world/levels';

await RAPIER.init();

export const STILL: PlayerInput = { x: 0, z: 0, sprint: false, crouch: false };

/** The real test area and player, without a screen. */
export function createGame({ crates = true, level: id = 'test-area' }: { crates?: boolean; level?: keyof typeof LEVELS } = {}) {
  const level = LEVELS[id];
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = TIME_STEP;
  // In tests the whole city is loaded at once.
  const boxes = id === 'city' ? [...level.boxes, ...Object.values(DISTRICT_BOXES).flat()] : level.boxes;
  if (id === 'city') world.createCollider(RAPIER.ColliderDesc.trimesh(TERRAIN.vertices, TERRAIN.indices));
  for (const b of boxes) {
    if (b.kind === 'crate' && !crates) continue;
    const q = new Quaternion().setFromEuler(new Euler(...b.rotation));
    const desc = b.kind === 'crate' ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.fixed();
    const body = world.createRigidBody(desc.setTranslation(...b.position).setRotation(q));
    const [w, h, d] = b.size;
    world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setDensity(80), body);
  }
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  const height = PLAYER.standHalfHeight + PLAYER.radius;
  const collider = world.createCollider(
    RAPIER.ColliderDesc.capsule(PLAYER.standHalfHeight, PLAYER.radius).setTranslation(0, height, 0),
    body,
  );
  const sim = new PlayerSim(RAPIER, world, body, collider, level.spawn);
  const rig = new CameraRig(RAPIER, world, body);
  world.step();

  const step = (input: PlayerInput) => {
    sim.step(input);
    world.step();
  };
  const run = (seconds: number, input: PlayerInput) => {
    for (let i = 0; i < Math.round(seconds / TIME_STEP); i++) step(input);
  };
  const place = (x: number, y: number, z: number) => {
    sim.teleport(x, y, z);
    run(0.3, { ...STILL, crouch: sim.crouching });
  };
  return { RAPIER, world, body, sim, rig, step, run, place };
}

/** Repeatable random numbers, so a failure can be reproduced. */
export function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A real vehicle in a real level, without a screen. */
export function createCar(level: keyof typeof LEVELS = 'pier-9', kind: VehicleKind = 'saloon') {
  const g = createGame({ level, crates: false });
  g.sim.teleport(0, -40, 0);
  const { position, yaw } = (LEVELS[level].vehicles.find((v) => v.kind === kind) ?? LEVELS['pier-9'].vehicles[0])!;
  const body = g.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(...(position as [number, number, number])).setRotation(turned(yaw)).setCanSleep(false));
  const { chassis, topSpeed } = SPECS[kind];
  const [w, h, l] = chassis.half;
  g.world.createCollider(RAPIER.ColliderDesc.cuboid(w, h, l).setTranslation(0, chassis.y, 0).setDensity(0).setFriction(0.2), body);
  const car = new CarSim(g.world, body, SPECS[kind]);
  const drive = (seconds: number, input: CarInput | (() => CarInput), each?: () => void) => {
    for (let i = 0; i < Math.round(seconds / TIME_STEP); i++) {
      car.step(typeof input === 'function' ? input() : input);
      g.world.step();
      each?.();
    }
  };
  return { ...g, body, car, drive, top: topSpeed };
}
