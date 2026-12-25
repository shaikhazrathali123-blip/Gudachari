/** The three vehicles as plain data. Nothing here imports physics or drawing, so any file can read it. */

export const VEHICLES = ['saloon', 'van', 'coupe'] as const;
export type VehicleKind = (typeof VEHICLES)[number];

export const VEHICLE_NAMES: Record<VehicleKind, string> = { saloon: 'saloon', van: 'van', coupe: 'coupe' };

/** Where a vehicle stands when a place is first built. */
export interface VehicleSpawn {
  id: string;
  kind: VehicleKind;
  position: readonly [number, number, number];
  yaw: number;
}

type Three = readonly [number, number, number];

/** Everything that makes one vehicle drive differently from another. Metres, kilograms and seconds. */
export interface VehicleSpec {
  mass: number;
  /** Height of the middle of the weight. Low, so nothing tips over in an ordinary turn. */
  weightHeight: number;
  /** How hard it is to pitch, turn and roll. */
  inertia: Three;
  topSpeed: number;
  reverseSpeed: number;
  engine: number;
  brake: number;
  handbrake: number;
  steerSlow: number;
  steerFast: number;
  steerRate: number;
  wheelRadius: number;
  /** Where each spring starts, measured from the middle of the car at ground level. Front wheels first. */
  wheels: readonly [Three, Three, Three, Three];
  spring: number;
  stiffness: number;
  /** Grip in heavy rain. */
  frontGrip: number;
  rearGrip: number;
  /** Rear grip with the handbrake on, low enough to slide. */
  slideGrip: number;
  /** How many times better it grips on a dry road. */
  dryGrip: number;
  /** The solid box: half its size, and the height of its middle. */
  chassis: { readonly half: Three; readonly y: number };
  /** Chase camera: distance behind, and the height it looks at. */
  camera: { readonly distance: number; readonly pivot: number };
}

const axles = (x: number, y: number, front: number, back: number): VehicleSpec['wheels'] => [[-x, y, front], [x, y, front], [-x, y, back], [x, y, back]];

export const SPECS: Record<VehicleKind, VehicleSpec> = {
  /** Easy to drive, with some weight. */
  saloon: {
    mass: 1250,
    weightHeight: 0.38,
    inertia: [1900, 2100, 620],
    topSpeed: 17,
    reverseSpeed: 5,
    engine: 4600,
    brake: 42,
    handbrake: 14,
    steerSlow: 0.58,
    steerFast: 0.13,
    steerRate: 2.6,
    wheelRadius: 0.33,
    wheels: axles(0.78, 0.6, -1.36, 1.32),
    spring: 0.3,
    stiffness: 34,
    frontGrip: 2.3,
    rearGrip: 2.15,
    slideGrip: 0.85,
    dryGrip: 1.35,
    chassis: { half: [0.86, 0.4, 2.2], y: 0.74 },
    camera: { distance: 5.9, pivot: 1.45 },
  },
  /** Heavy, slow and soft. */
  van: {
    mass: 2400,
    weightHeight: 0.5,
    inertia: [5200, 5800, 1700],
    topSpeed: 14,
    reverseSpeed: 4,
    engine: 7600,
    brake: 66,
    handbrake: 27,
    steerSlow: 0.52,
    steerFast: 0.12,
    steerRate: 1.9,
    wheelRadius: 0.36,
    wheels: axles(0.84, 0.66, -1.62, 1.55),
    spring: 0.32,
    stiffness: 25,
    frontGrip: 1.9,
    rearGrip: 1.8,
    slideGrip: 0.8,
    dryGrip: 1.35,
    chassis: { half: [0.96, 0.83, 2.52], y: 1.25 },
    camera: { distance: 7.6, pivot: 2.05 },
  },
  /** Light and fast. */
  coupe: {
    mass: 1050,
    weightHeight: 0.33,
    inertia: [1450, 1650, 500],
    topSpeed: 27,
    reverseSpeed: 6,
    engine: 6700,
    brake: 50,
    handbrake: 13,
    steerSlow: 0.56,
    steerFast: 0.09,
    steerRate: 3.1,
    wheelRadius: 0.33,
    wheels: axles(0.8, 0.58, -1.32, 1.3),
    spring: 0.28,
    stiffness: 42,
    frontGrip: 2.65,
    rearGrip: 2.5,
    slideGrip: 0.95,
    dryGrip: 1.35,
    chassis: { half: [0.88, 0.34, 2.14], y: 0.67 },
    camera: { distance: 5.7, pivot: 1.25 },
  },
};

/** The size the wheel model was made. Other vehicles scale it. */
export const CAR_WHEEL_RADIUS = SPECS.saloon.wheelRadius;
