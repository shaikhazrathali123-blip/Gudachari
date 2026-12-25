import type { Capsule, DynamicRayCastVehicleController, Ray, RigidBody, Rotation, Vector, World } from '@dimforge/rapier3d-compat';
import { TIME_STEP } from '../player/playerSim';
import { SPECS, type VehicleSpec } from './specs';

export interface CarInput {
  /** -1 is brake then reverse, 1 is full speed ahead. */
  throttle: number;
  /** -1 is full left, 1 is full right. */
  steer: number;
  handbrake: boolean;
}

/** The saloon, which is also the shape of the police cars. */
export const CAR = SPECS.saloon;
export const CHASSIS = CAR.chassis;

/** The share of top speed a wreck loses. */
const DAMAGE_SLOWS = 0.45;
/** A knock that changes the speed by less than this, in metres per second, does no harm. */
const HARMLESS = 1.5;
/** Damage for each metre per second above that. A saloon hitting a wall flat out loses about a third. */
const HARM = 0.022;

export const PARKED: Readonly<CarInput> = { throttle: 0, steer: 0, handbrake: true };

/** Car physics with no rendering in it. Call step once before each physics step. */
export class CarSim {
  /** Metres per second. Negative in reverse. */
  speed = 0;
  steering = 0;
  braking = false;
  yaw = 0;
  /** From 0 to 1. Lowers the top speed, but the car can always be driven. */
  damage = 0;
  /** 0 is a dry road, 1 is heavy rain. */
  rain = 1;

  readonly controller: DynamicRayCastVehicleController;
  private upsideDown = 0;
  /** Where the car is parked on a slope. */
  private holding = false;
  private holdX = 0;
  private holdZ = 0;
  /** Velocity after the tyres pushed, before the world did. Any sudden change since then was a collision. */
  private readonly before = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly world: World,
    private readonly body: RigidBody,
    readonly spec: VehicleSpec = CAR,
  ) {
    const [pitch, turn, roll] = spec.inertia;
    body.setAdditionalMassProperties(spec.mass, { x: 0, y: spec.weightHeight, z: 0 }, { x: pitch, y: turn, z: roll }, { x: 0, y: 0, z: 0, w: 1 }, true);
    // Rapier would only do this in its next step. Until then the car has no mass, and a wheel on a slope makes everything NaN.
    body.recomputeMassPropertiesFromColliders();
    body.setAngularDamping(0.6);
    const c = world.createVehicleController(body);
    c.indexUpAxis = 1;
    c.setIndexForwardAxis = 2;
    spec.wheels.forEach(([x, y, z], i) => {
      c.addWheel({ x, y, z }, { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, spec.spring, spec.wheelRadius);
      c.setWheelSuspensionStiffness(i, spec.stiffness);
      c.setWheelSuspensionCompression(i, 3.2);
      c.setWheelSuspensionRelaxation(i, 4.2);
      c.setWheelMaxSuspensionTravel(i, 0.2);
      c.setWheelMaxSuspensionForce(i, 30000);
      c.setWheelSideFrictionStiffness(i, 0.9);
      c.setWheelFrictionSlip(i, i < 2 ? spec.frontGrip : spec.rearGrip);
    });
    this.controller = c;
    this.read();
    this.remember();
  }

  dispose(): void {
    this.world.removeVehicleController(this.controller);
  }

  step(input: Readonly<CarInput>): void {
    this.read(true);
    const { controller: c, spec, speed } = this;
    const { throttle, handbrake } = input;

    // Dry tyres hold better, so the car also stops sooner and takes a tighter line. In heavy rain this is exactly 1.
    const grip = 1 + (spec.dryGrip - 1) * (1 - this.rain);
    const quick = Math.min(1, Math.abs(speed) / spec.topSpeed);
    const wanted = -input.steer * (spec.steerSlow + (spec.steerFast * grip - spec.steerSlow) * Math.sqrt(quick));
    const change = spec.steerRate * TIME_STEP;
    this.steering += Math.min(change, Math.max(-change, wanted - this.steering));

    // Pulling back slows the car first, and only then reverses it.
    const against = (throttle < 0 && speed > 0.6) || (throttle > 0 && speed < -0.6);
    this.braking = against || handbrake;
    const limit = throttle > 0 ? spec.topSpeed * (1 - DAMAGE_SLOWS * this.damage) : spec.reverseSpeed;
    const pull = against || handbrake ? 0 : throttle * spec.engine * Math.max(0, 1 - (Math.abs(speed) / limit) ** 3);
    const heavy = spec.mass / CAR.mass;
    const brake = against ? spec.brake * grip * Math.abs(throttle) : throttle === 0 ? (Math.abs(speed) < 0.5 ? 12 : 1.6) * heavy : 0;

    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      c.setWheelSteering(i, front ? this.steering : 0);
      c.setWheelEngineForce(i, front ? -pull / 2 : 0);
      c.setWheelBrake(i, brake + (handbrake && !front ? spec.handbrake : 0));
      const hold = front ? spec.frontGrip : handbrake && Math.abs(speed) > 3 ? spec.slideGrip : spec.rearGrip;
      c.setWheelFrictionSlip(i, hold * grip);
    }
    c.updateVehicle(TIME_STEP);
    if (handbrake && throttle === 0) this.holdOnSlope();
    else this.holding = false;
    this.recover();
    this.remember();
  }

  /** Places the car, standing still. */
  place(x: number, y: number, z: number, q: { x: number; y: number; z: number; w: number }): void {
    this.body.setTranslation({ x, y, z }, true);
    this.body.setRotation(q, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.steering = 0;
    this.holding = false;
    this.read();
    this.remember();
  }

  private remember(): void {
    const v = this.body.linvel();
    this.before.x = v.x;
    this.before.y = v.y;
    this.before.z = v.z;
  }

  /** Tyres in Rapier creep downhill by a few centimetres a second. This keeps a parked car in its place. Flat ground is left alone. */
  private holdOnSlope(): void {
    const q = this.body.rotation();
    const v = this.body.linvel();
    const up = 1 - 2 * (q.x * q.x + q.z * q.z);
    let wheels = 0;
    for (let i = 0; i < 4; i++) if (this.controller.wheelIsInContact(i)) wheels++;
    if (up > 0.998 || up < 0.9 || wheels < 3 || Math.hypot(v.x, v.z) > 0.3) {
      this.holding = false;
      return;
    }
    const p = this.body.translation();
    if (!this.holding) {
      this.holding = true;
      this.holdX = p.x;
      this.holdZ = p.z;
    }
    v.x = (this.holdX - p.x) * 10;
    v.z = (this.holdZ - p.z) * 10;
    this.body.setLinvel(v, true);
  }

  /** Turns a collision since the last step into damage. Knocks through the wheels, such as landings, do not count. */
  private feelKnock(v: Vector, q: Rotation): void {
    const x = v.x - this.before.x;
    const y = v.y - this.before.y;
    const z = v.z - this.before.z;
    // The part of the change along the car's own up.
    const up = x * 2 * (q.x * q.y - q.w * q.z) + y * (1 - 2 * (q.x * q.x + q.z * q.z)) + z * 2 * (q.y * q.z + q.w * q.x);
    const knock = Math.sqrt(Math.max(0, x * x + y * y + z * z - up * up));
    if (knock > HARMLESS) this.damage = Math.min(1, this.damage + (knock - HARMLESS) * HARM);
  }

  private read(knocks = false): void {
    const q = this.body.rotation();
    const v = this.body.linvel();
    if (knocks) this.feelKnock(v, q);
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
    this.place(p.x, (groundUnder(this.world, p.x, p.y + 0.5, p.z, this.body) ?? p.y) + 0.3, p.z, turned(this.yaw));
  }
}

export function turned(yaw: number) {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

const DOWN = { x: 0, y: -1, z: 0 };

/** Height of the first solid thing below a place, leaving out the car itself. Null when there is none near. */
function groundUnder(world: World, x: number, y: number, z: number, car: RigidBody): number | null {
  const hit = world.castRay({ origin: { x, y, z }, dir: DOWN } as Ray, 8, true, undefined, undefined, undefined, car);
  return hit ? y - hit.timeOfImpact : null;
}

/** Room between the side of the car and the middle of the person, and the same at the ends. */
const BESIDE = 0.64;
const BEYOND = 0.7;
/** Steeper than this, in metres up or down for each metre along, is a wall or a drop and not a way out. */
const STEEPEST = 0.6;

/** The first place beside the car with room to stand and no wall on the way: right, left, behind, in front. Null when boxed in. */
export function findExit(
  world: World,
  person: Capsule,
  car: RigidBody,
  yaw: number,
  half: readonly [number, number, number] = CHASSIS.half,
): { x: number; y: number; z: number } | null {
  const c = car.translation();
  const lift = person.halfHeight + person.radius + 0.08;
  const base = groundUnder(world, c.x, c.y + 0.5, c.z, car) ?? c.y;
  const out = half[0] + BESIDE;
  const along = half[2] + BEYOND;
  for (const [side, back] of [[out, 0.2], [-out, 0.2], [0, along], [0, -along]] as const) {
    const dx = Math.cos(yaw) * side + Math.sin(yaw) * back;
    const dz = -Math.sin(yaw) * side + Math.cos(yaw) * back;
    const ground = groundUnder(world, c.x + dx, base + 2, c.z + dz, car);
    if (ground === null || Math.abs(ground - base) > STEEPEST * Math.hypot(dx, dz)) continue;
    const blocked = world.castShape(
      { x: c.x, y: base + lift, z: c.z }, { x: 0, y: 0, z: 0, w: 1 }, { x: dx, y: ground - base, z: dz }, person, 0, 1, true,
      undefined, undefined, undefined, car,
    );
    if (blocked) continue;
    // On a slope a tall van leans over the place below it.
    const under = world.intersectionWithShape({ x: c.x + dx, y: ground + lift, z: c.z + dz }, { x: 0, y: 0, z: 0, w: 1 }, person);
    if (!under) return { x: c.x + dx, y: ground + 0.05, z: c.z + dz };
  }
  return null;
}
