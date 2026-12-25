import type { Ball, RigidBody, World } from '@dimforge/rapier3d-compat';
import { IDENTITY } from '../player/playerSim';
import { SPECS, type VehicleKind } from '../vehicles/specs';

type Rapier = Pick<typeof import('@dimforge/rapier3d-compat'), 'Ball'>;

const STAND_PIVOT = 1.55;
const CROUCH_PIVOT = 0.85;
const ON_FOOT = { shoulder: 0.5, distance: 2.7, minPitch: -1.1, maxPitch: 1.2 };
const DRIVING = { minPitch: -0.05, maxPitch: 0.9 };
/** Metres further back for each metre per second. */
const SPEED_REACH = 0.05;
/** The usual look down behind a car on flat ground. */
const CHASE_PITCH = 0.2;
/** A jump in height bigger than this is a new place, not a hill. */
const NEW_PLACE = 1.5;
/** Bigger than the distance from the camera to the corners of its near plane, so walls are never cut open. */
export const CAMERA_RADIUS = 0.2;

/** Smoothing that gives the same result at every frame rate. */
export function damp(from: number, to: number, speed: number, dt: number): number {
  return to + (from - to) * Math.exp(-speed * dt);
}

/** Over-the-shoulder camera. It sweeps a ball out from the player's head and stops at the first wall. */
export class CameraRig {
  yaw = 0;
  /** Positive looks down. */
  pitch = 0.15;
  readonly position = { x: 0, y: 0, z: 0 };
  /** Distance from the head, used to hide the player when the camera is very close. */
  distance = ON_FOOT.distance;

  private driving = false;
  private kind: VehicleKind = 'saloon';
  private carSpeed = 0;
  /** Height and slope of the road under the car, smoothed. */
  private road = 0;
  private slope = 0;
  private lastX = 0;
  private lastZ = 0;
  private reach = ON_FOOT.distance;
  private shoulder = ON_FOOT.shoulder;
  private ignore: RigidBody;
  private side = ON_FOOT.shoulder;
  private pivotHeight = STAND_PIVOT;
  private readonly ball: Ball;
  private readonly origin = { x: 0, y: 0, z: 0 };
  private readonly dir = { x: 0, y: 0, z: 0 };

  constructor(
    rapier: Rapier,
    private readonly world: World,
    private readonly walker: RigidBody,
  ) {
    this.ignore = walker;
    this.ball = new rapier.Ball(CAMERA_RADIUS);
  }

  /** Sits further back behind a car, and ignores the car itself. Null goes back to walking. */
  follow(car: RigidBody | null, kind: VehicleKind = 'saloon', speed = 0): void {
    this.driving = car !== null;
    this.ignore = car ?? this.walker;
    this.kind = kind;
    this.carSpeed = Math.abs(speed);
  }

  /** Drifts round to look along `yaw`. */
  settleBehind(yaw: number, speed: number, dt: number): void {
    const turn = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.yaw += turn - damp(turn, 0, speed, dt);
    // Look up a hill when climbing, and down it when descending.
    this.pitch = damp(this.pitch, Math.max(DRIVING.minPitch, CHASE_PITCH - this.slope * 0.7), speed, dt);
  }

  turn(yaw: number, pitch: number): void {
    this.yaw = (this.yaw - yaw) % (Math.PI * 2);
    const { minPitch, maxPitch } = this.driving ? DRIVING : ON_FOOT;
    this.pitch = Math.min(maxPitch, Math.max(minPitch, this.pitch + pitch));
  }

  update(feet: { x: number; y: number; z: number }, crouching: boolean, dt: number): void {
    const { driving } = this;
    const { distance, pivot } = SPECS[this.kind].camera;
    this.pivotHeight = damp(this.pivotHeight, driving ? pivot : crouching ? CROUCH_PIVOT : STAND_PIVOT, 14, dt);
    this.reach = damp(this.reach, driving ? distance + this.carSpeed * SPEED_REACH : ON_FOOT.distance, 7, dt);
    this.shoulder = damp(this.shoulder, driving ? 0 : ON_FOOT.shoulder, 7, dt);
    this.followRoad(feet, dt);
    const { origin, dir } = this;
    origin.x = feet.x;
    origin.y = this.road + this.pivotHeight;
    origin.z = feet.z;

    // How far the shoulder can go sideways before touching a wall beside the player.
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    dir.x = rightX;
    dir.y = 0;
    dir.z = rightZ;
    this.side = this.ease(this.side, this.sweep(this.shoulder), dt);

    // One sweep from the head straight to the camera's place. Starting at the head keeps door frames
    // just behind the player from pulling the camera right in.
    const flat = Math.cos(this.pitch) * this.reach;
    const x = rightX * this.side + Math.sin(this.yaw) * flat;
    const y = Math.sin(this.pitch) * this.reach;
    const z = rightZ * this.side + Math.cos(this.yaw) * flat;
    const length = Math.hypot(x, y, z);
    dir.x = x / length;
    dir.y = y / length;
    dir.z = z / length;
    this.distance = Math.min(length, this.ease(this.distance, this.sweep(length), dt));

    this.position.x = origin.x + dir.x * this.distance;
    this.position.y = origin.y + dir.y * this.distance;
    this.position.z = origin.z + dir.z * this.distance;
  }

  /** Takes the bounce of the springs out of the view. On foot the camera follows exactly. */
  private followRoad(feet: { x: number; y: number; z: number }, dt: number): void {
    const dx = feet.x - this.lastX;
    const dz = feet.z - this.lastZ;
    const rise = feet.y - this.road;
    this.lastX = feet.x;
    this.lastZ = feet.z;
    if (!this.driving || Math.abs(rise) > NEW_PLACE) {
      this.road = feet.y;
      this.slope = 0;
      return;
    }
    const before = this.road;
    this.road = damp(before, feet.y, 12, dt);
    // Metres moved in the direction the camera looks, so reversing up a hill still counts as facing down it.
    const ahead = -Math.sin(this.yaw) * dx - Math.cos(this.yaw) * dz;
    if (Math.abs(ahead) < 0.01) return;
    this.slope = damp(this.slope, Math.max(-0.3, Math.min(0.3, (this.road - before) / ahead)), 3, dt);
  }

  /** Pull in at once, so the camera never enters a wall. Move back out smoothly. */
  private ease(current: number, clear: number, dt: number): number {
    return clear < current ? clear : Math.min(clear, damp(current, clear, 8, dt));
  }

  private sweep(length: number): number {
    const hit = this.world.castShape(
      this.origin,
      IDENTITY,
      this.dir,
      this.ball,
      0,
      length,
      true,
      undefined,
      undefined,
      undefined,
      this.ignore,
    );
    return hit ? Math.max(0, hit.time_of_impact - 0.01) : length;
  }
}
