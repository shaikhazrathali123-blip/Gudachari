import type { Collider, World } from '@dimforge/rapier3d-compat';
import { Euler, Quaternion } from 'three';
import { DISTRICT_BOXES, type DistrictId } from './city';
import type { Loader } from './streaming';
import type { BoxSpec } from './testArea';

type Rapier = Pick<typeof import('@dimforge/rapier3d-compat'), 'ColliderDesc'>;
type Steps = ReturnType<Loader>;

/** Solid boxes made in one step. Small enough that a step takes far less than a frame's loading time. */
const BATCH = 12;

export function addBox(world: World, rapier: Rapier, b: BoxSpec): Collider {
  const [x, y, z] = b.position;
  const desc = rapier.ColliderDesc.cuboid(b.size[0] / 2, b.size[1] / 2, b.size[2] / 2).setTranslation(x, y, z);
  if (b.rotation.some((r) => r !== 0)) desc.setRotation(new Quaternion().setFromEuler(new Euler(...b.rotation)));
  return world.createCollider(desc);
}

export function removeAll(world: World, colliders: Collider[]): void {
  // When the whole place closes, physics may already have been thrown away, and the colliders with it.
  for (const c of colliders) if (world.getCollider(c.handle) === c) world.removeCollider(c, false);
  colliders.length = 0;
}

/** The solid half of loading a district. Fixed colliders need no bodies. */
export function* solidSteps(world: World, rapier: Rapier, boxes: readonly BoxSpec[]): Steps {
  const made: Collider[] = [];
  for (const b of boxes) {
    made.push(addBox(world, rapier, b));
    if (made.length % BATCH === 0) yield;
  }
  return () => removeAll(world, made);
}

/**
 * Solid first and drawn last, so nothing near can be seen before it can be touched.
 * Physics notices new colliders at its next step. While playing, that is long before a car gets there.
 */
export function districtLoader(world: World, rapier: Rapier, draw: Loader): Loader {
  return function* (id: DistrictId) {
    const removeSolid = yield* solidSteps(world, rapier, DISTRICT_BOXES[id]);
    const removeDrawn = yield* draw(id);
    return () => {
      removeDrawn();
      removeSolid();
    };
  };
}

/** Lets physics find new colliders straight away, without moving anything. For starting, before the first real step. */
export function noticeColliders(world: World): void {
  const usual = world.timestep;
  world.timestep = 0;
  world.step();
  world.timestep = usual;
}
