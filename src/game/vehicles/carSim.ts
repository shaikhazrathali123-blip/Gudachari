import type { Capsule, DynamicRayCastVehicleController, RigidBody, World } from '@dimforge/rapier3d-compat';
import { TIME_STEP } from '../player/playerSim';

export interface CarInput {
  /** -1 is brake then reverse, 1 is full speed ahead. */
  throttle: number;
  /** -1 is full left, 1 is full right. */
  steer: number;
  handbrake: boolean;
}

/** An easy-to-drive saloon with some weight. Grip is set for a wet road. */
export const CAR = {
  mass: 1250,
  topSpeed: 17,
  reverseSpeed: 5,
  engine: 4600,
  brake: 42,
  handbrake: 14,
  steerSlow: 0.58,
  steerFast: 0.13,
  steerRate: 2.6,
  wheelRadius: 0.33,
  /** Where each spring starts, measured from the middle of the car at ground level. Front wheels first. */
  wheels: [
    [-0.78, 0.6, -1.36],
    [0.78, 0.6, -1.36],
    [-0.78, 0.6, 1.32],
    [0.78, 0.6, 1.32],
  ],
  spring: 0.3,
  frontGrip: 2.3,
  rearGrip: 2.15,
  /** Rear grip with the handbrake on, low enough to slide. */
  slideGrip: 0.85,
} as const;

export const CHASSIS = { half: [0.86, 0.4, 2.2], y: 0.74 } as const;

export const PARKED: Readonly<CarInput> = { throttle: 0, steer: 0, handbrake: true };

/** Car physics with no rendering in it. Call step once before each physics step. */
export class CarSim {
  /** Metres per second. Negative in reverse. */
  speed = 0;
  steering = 0;
  braking = false;
  yaw = 0;

  readonly controller: DynamicRayCastVehicleController;
  private upsideDown = 0;

  constructor(
    private readonly world: World,
    private readonly body: RigidBody,
  ) {
    body.setAdditionalMassProperties(CAR.mass, { x: 0, y: 0.38, z: 0 }, { x: 1900, y: 2100, z: 620 }, { x: 0, y: 0, z: 0, w: 1 }, true);
    body.setAngularDamping(0.6);
    const c = world.createVehicleController(body);
    c.indexUpAxis = 1;
    c.setIndexForwardAxis = 2;
    CAR.wheels.forEach(([x, y, z], i) => {
      c.addWheel({ x, y, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, CAR.spring, CAR.wheelRadius);
      c.setWheelSuspensionStiffness(i, 34);
      c.setWheelSuspensionCompression(i, 3.2);
      c.setWheelSuspensionRelaxation(i, 4.2);
      c.setWheelMaxSuspensionTravel(i, 0.2);
      c.setWheelMaxSuspensionForce(i, 30000);
      c.setWheelSideFrictionStiffness(i, 0.9);
      c.setWheelFrictionSlip(i, i < 2 ? CAR.frontGrip : CAR.rearGrip);
    });
    this.controller = c;
    this.read();
  }

  dispose(): void {
    this.world.removeVehicleController(this.controller);
  }

  step(input: Readonly<CarInput>): void {
    this.read();
    const c = this.controller;
    const speed = this.speed;
    const { throttle, handbrake } = input;

    const quick = Math.min(1, Math.abs(speed) / CAR.topSpeed);
    const wanted = -input.steer * (CAR.steerSlow + (CAR.steerFast - CAR.steerSlow) * Math.sqrt(quick));
    const change = CAR.steerRate * TIME_STEP;
    this.steering += Math.min(change, Math.max(-change, wanted - this.steering));

    // Pulling back slows the car first, and only then reverses it.
    const against = (throttle < 0 && speed > 0.6) || (throttle > 0 && speed < -0.6);
    this.braking = against || handbrake;
    const limit = throttle > 0 ? CAR.topSpeed : CAR.reverseSpeed;
    const pull = against || handbrake ? 0 : throttle * CAR.engine * Math.max(0, 1 - (Math.abs(speed) / limit) ** 3);
    const brake = against ? CAR.brake * Math.abs(throttle) : throttle === 0 ? (Math.abs(speed) < 0.5 ? 12 : 1.6) : 0;

    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      c.setWheelSteering(i, front ? this.steering : 0);
      c.setWheelEngineForce(i, front ? -pull / 2 : 0);
      c.setWheelBrake(i, brake + (handbrake && !front ? CAR.handbrake : 0));
      if (!front) c.setWheelFrictionSlip(i, handbrake && Math.abs(speed) > 3 ? CAR.slideGrip : CAR.rearGrip);
    }
    c.updateVehicle(TIME_STEP);
    this.recover();
  }

  /** Places the car, standing still. */
  place(x: number, y: number, z: number, q: { x: number; y: number; z: number; w: number }): void {
    this.body.setTranslation({ x, y, z }, true);
    this.body.setRotation(q, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steering = 0;
    this.read();
  }

  private read(): void {
    const q = this.body.rotation();
    const v = this.body.linvel();
    // The car's own north, turned into world space.
    const fx = -2 * (q.x * q.z + q.w * q.y);
    const fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
    this.speed = v.x * fx + v.z * fz;
    this.yaw = Math.atan2(-fx, -fz);
  }

  /** Puts the car back on its wheels if it has been on its side for two seconds. */
  private recover(): void {
    const q = this.body.rotation();
    const up = 1 - 2 * (q.x * q.x + q.z * q.z);
    this.upsideDown = up < 0.4 ? this.upsideDown + TIME_STEP : 0;
    if (this.upsideDown < 2) return;
    this.upsideDown = 0;
    const p = this.body.translation();
    this.place(p.x, 0.3, p.z, turned(this.yaw));
  }
}

export function turned(yaw: number) {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

/** Places beside the car to step out to, driver's side first: right, left, behind, in front. */
export const EXITS: readonly (readonly [number, number])[] = [
  [1.5, 0.2],
  [-1.5, 0.2],
  [0, 2.9],
  [0, -2.9],
];

/** The first place beside the car with room to stand and no wall on the way. Null when boxed in. */
export function findExit(world: World, person: Capsule, car: RigidBody, yaw: number): { x: number; y: number; z: number } | null {
  const c = car.translation();
  const lift = person.halfHeight + person.radius + 0.08;
  for (const [side, back] of EXITS) {
    const dx = Math.cos(yaw) * side + Math.sin(yaw) * back;
    const dz = -Math.sin(yaw) * side + Math.cos(yaw) * back;
    const blocked = world.castShape(
      { x: c.x, y: lift, z: c.z }, { x: 0, y: 0, z: 0, w: 1 }, { x: dx, y: 0, z: dz }, person, 0, 1, true,
      undefined, undefined, undefined, car,
    );
    if (!blocked) return { x: c.x + dx, y: 0.05, z: c.z + dz };
  }
  return null;
}
