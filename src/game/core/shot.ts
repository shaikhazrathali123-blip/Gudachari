import type { PerspectiveCamera } from 'three';
import { damp } from './cameraRig';
import { readout } from './readout';
import { session } from './session';

/** Takes the camera away from Rhea while a screen is open. She is hidden for as long as it is set. */
export const shot = { current: null as ((camera: PerspectiveCamera, dt: number) => void) | null };

/**
 * Holds on somebody's face, from Rhea's side. `distance` may change, and the camera follows slowly.
 * `raise` moves the face up the picture, because the words cover the bottom of the screen.
 * On a phone held sideways the words are on the right instead, so with `aside` the face moves to the left.
 */
export function onFace(person: string, distance: () => number, raise = 0.16, aside = false): NonNullable<typeof shot.current> {
  let d = distance() + 0.5;
  const sideways = window.matchMedia('(max-height: 30rem) and (orientation: landscape)');
  return (camera, dt) => {
    const p = session.people[person];
    if (!p) return;
    d = damp(d, distance(), 1.6, dt);
    const dx = readout.x - p.x;
    const dz = readout.z - p.z;
    const length = Math.hypot(dx, dz) || 1;
    const eyes = p.eyes ?? 1.6;
    camera.position.set(p.x + (dx / length) * d, eyes + 0.02, p.z + (dz / length) * d);
    const beside = aside && sideways.matches;
    const left = beside ? 0.29 * camera.aspect : 0;
    camera.lookAt(p.x + (dz / length) * left * d, eyes - (beside ? 0.05 : raise) * d, p.z - (dx / length) * left * d);
  };
}
