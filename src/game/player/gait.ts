/**
 * How a person moves, as joint angles in radians. Nothing here knows about 3D models, so it can be tested.
 * Turning a joint by a positive angle swings what hangs from it forwards. A phase of 0 is a heel touching the ground.
 */

/** Hip to knee, knee to ankle, and the sole around the ankle, in metres. */
export interface Legs {
  thigh: number;
  shin: number;
  ankle: number;
  heel: number;
  toe: number;
}

export interface LegPose {
  hip: number;
  knee: number;
  ankle: number;
}

export interface Pose {
  left: LegPose;
  right: LegPose;
  /** Height of the hips above the ground. */
  hips: number;
  lean: number;
  twist: number;
  sway: number;
  /** Metres that the hips move to the side, and radians that each leg comes in. */
  shift: number;
  narrow: number;
  armLeft: number;
  armRight: number;
  elbowLeft: number;
  elbowRight: number;
}

/** How much of each movement is mixed in. `move` goes from 0 when standing to 1 at a walk. */
export interface Mix {
  move: number;
  run: number;
  crouch: number;
}

const TURN = Math.PI * 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const smooth = (t: number) => t * t * (3 - 2 * t);
const unit = (v: number) => Math.min(1, Math.max(0, v));

/** What sets one way of moving apart from another. Lengths are in metres. */
interface Style {
  /** From one heel landing to the other foot's heel landing. */
  step: number;
  /** The part of the whole cycle that a foot spends on the ground. */
  stance: number;
  /** How far in front of the hips the foot lands. */
  land: number;
  /** Tilt of the sole on landing (toes up) and on leaving (heel up). */
  toesUp: number;
  heelUp: number;
  /** How high the foot is carried forwards. */
  carry: number;
  /** Hip height as a part of the straight leg, and how much it rises and falls. */
  height: number;
  bob: number;
  lean: number;
  twist: number;
  sway: number;
  /** How far the hips move over the standing leg, and how far in the feet are placed. */
  shift: number;
  narrow: number;
  arm: number;
  elbow: number;
}

const WALK: Style = { step: 0.77, stance: 0.57, land: 0.31, toesUp: 0.3, heelUp: 1.12, carry: 0.035, height: 0.98, bob: 0.014, lean: 0.045, twist: 0.09, sway: 0.045, shift: 0.022, narrow: 0.045, arm: 0.36, elbow: 0.26 };
const RUN: Style = { step: 1.7, stance: 0.24, land: 0.25, toesUp: 0.06, heelUp: 1.2, carry: 0.24, height: 0.945, bob: -0.035, lean: 0.17, twist: 0.15, sway: 0.03, shift: 0.01, narrow: 0.06, arm: 0.66, elbow: 1.4 };
const CROUCH: Style = { step: 0.56, stance: 0.62, land: 0.32, toesUp: 0.12, heelUp: 0.5, carry: 0.05, height: 0.62, bob: 0.008, lean: 0.55, twist: 0.06, sway: 0.03, shift: 0.02, narrow: 0, arm: 0.13, elbow: 0.45 };
const KEYS = Object.keys(WALK) as (keyof Style)[];

const blended = { ...WALK };
/** The style for this mix. The same object every time, so nothing is thrown away each frame. */
function styleOf(m: Mix): Style {
  for (const k of KEYS) blended[k] = mix(mix(WALK[k], RUN[k], m.run), CROUCH[k], m.crouch);
  return blended;
}

/** How far the lowest part of a tilted foot is below its ankle. */
const depth = (l: Legs, tilt: number) => Math.max(l.ankle * Math.cos(tilt) - l.toe * Math.sin(tilt), l.ankle * Math.cos(tilt) + l.heel * Math.sin(tilt));

interface Foot {
  /** Ankle, in front of the hips and above the ground. */
  x: number;
  y: number;
  tilt: number;
}

/** Where the ankle is while the foot is on the ground. `u` goes from 0 on landing to 1 on leaving. */
function planted(u: number, s: Style, l: Legs, out: Foot): void {
  const tilt = u < 0.18 ? s.toesUp * (1 - smooth(u / 0.18)) : u > 0.45 ? -s.heelUp * ((u - 0.45) / 0.55) ** 1.8 : 0;
  // The foot rolls over whichever end touches: the heel first, then the toes. That end does not move over the ground.
  const end = tilt < 0 ? l.toe : -l.heel;
  const flat = s.land - u * s.stance * 2 * s.step;
  out.x = flat + end - (end * Math.cos(tilt) + l.ankle * Math.sin(tilt));
  out.y = depth(l, tilt);
  out.tilt = tilt;
}

const from: Foot = { x: 0, y: 0, tilt: 0 };
const to: Foot = { x: 0, y: 0, tilt: 0 };

/** Where the ankle is at any moment. `cycle` goes from 0 to 1, and 0 is the heel landing. */
function footAt(cycle: number, s: Style, l: Legs, out: Foot): void {
  if (cycle < s.stance) return planted(cycle / s.stance, s, l, out);
  const v = (cycle - s.stance) / (1 - s.stance);
  planted(1, s, l, from);
  planted(0, s, l, to);
  // Leaves and lands at the speed of the ground, so the foot neither jerks away nor stamps.
  const ground = -2 * s.step * (1 - s.stance);
  const v2 = v * v;
  const v3 = v2 * v;
  out.x = (2 * v3 - 3 * v2 + 1) * from.x + (v3 - 2 * v2 + v) * ground * 0.25 + (3 * v2 - 2 * v3) * to.x + (v3 - v2) * ground * 0.45;
  out.tilt = from.tilt * (1 - smooth(unit(v / 0.62))) + to.tilt * smooth(unit((v - 0.5) / 0.5));
  out.y = depth(l, out.tilt) + s.carry * Math.sin(Math.PI * v ** 0.85) ** 2;
}

const STRAIGHT = 0.9985;

/** Bends the leg so that the ankle comes to `foot` when the hip is `hips` above the ground. */
function bend(foot: Foot, hips: number, l: Legs): LegPose {
  const down = hips - foot.y;
  const far = Math.min((l.thigh + l.shin) * STRAIGHT, Math.max(Math.abs(l.thigh - l.shin) + 0.05, Math.hypot(foot.x, down)));
  const inside = (l.thigh ** 2 + l.shin ** 2 - far ** 2) / (2 * l.thigh * l.shin);
  const knee = -(Math.PI - Math.acos(Math.max(-1, Math.min(1, inside))));
  const above = Math.acos(Math.max(-1, Math.min(1, (l.thigh ** 2 + far ** 2 - l.shin ** 2) / (2 * l.thigh * far))));
  const hip = Math.atan2(foot.x, down) + above;
  return { hip, knee, ankle: foot.tilt - hip - knee };
}

/** How far the lowest part of the foot is below the hip. */
export function reach(l: Legs, p: LegPose): number {
  return l.thigh * Math.cos(p.hip) + l.shin * Math.cos(p.hip + p.knee) + depth(l, p.hip + p.knee + p.ankle);
}

/** The highest the hips can be with the ankle still where it should be. */
const highest = (foot: Foot, l: Legs) => foot.y + Math.sqrt(Math.max(0.01, ((l.thigh + l.shin) * STRAIGHT) ** 2 - foot.x ** 2));

const footL: Foot = { x: 0, y: 0, tilt: 0 };
const footR: Foot = { x: 0, y: 0, tilt: 0 };

export function pose(phase: number, m: Mix, l: Legs): Pose {
  const s = styleOf(m);
  const cycle = (((phase / TURN) % 1) + 1) % 1;
  footAt(cycle, s, l, footL);
  footAt((cycle + 0.5) % 1, s, l, footR);
  // Standing still, both feet are flat under the hips. A crouch sits back, so there they are a little in front.
  for (const f of [footL, footR]) {
    f.x = mix(m.crouch * 0.06, f.x, m.move);
    f.tilt *= m.move;
    f.y = mix(l.ankle, f.y, m.move);
    f.y = Math.max(f.y, depth(l, f.tilt));
  }
  const straight = l.thigh + l.shin;
  // Highest over the standing leg in a walk. In a run that is the lowest moment, and the highest is in the air.
  const middle = s.stance * 0.5;
  const wanted = l.ankle + straight * mix(mix(0.9985, 0.62, m.crouch), s.height, m.move) + m.move * s.bob * Math.cos(2 * TURN * (cycle - middle));
  // A smooth "lowest of three", so the hips never change direction suddenly.
  const soft = 70;
  const limits = [wanted, highest(footL, l), highest(footR, l)];
  const hips = m.move < 0.001 ? Math.min(...limits) : Math.min(...limits, -Math.log(limits.reduce((sum, h) => sum + Math.exp(-soft * h), 0)) / soft);

  const beat = Math.cos(phase);
  // From one standing leg to the other: 1 on the left, -1 on the right.
  const over = Math.sin(phase - 0.25);
  const arms = Math.cos(phase - 0.2);
  const arm = m.move * s.arm;
  const still = m.crouch * 0.45;
  return {
    left: bend(footL, hips, l),
    right: bend(footR, hips, l),
    hips,
    lean: -(m.move * s.lean + (1 - m.move) * m.crouch * 0.5),
    // The left hip goes forwards with the left leg. The right side of the hips drops while the left leg stands.
    twist: -m.move * s.twist * beat,
    sway: -m.move * s.sway * over,
    shift: -m.move * s.shift * over,
    narrow: m.move * s.narrow,
    armLeft: arm * (0.12 - arms) + still,
    armRight: arm * (0.12 + arms) + still,
    // An arm bends as it comes forwards, and hangs straighter behind.
    elbowLeft: mix(0.1 + still, s.elbow * (1 - 0.4 * arms), m.move),
    elbowRight: mix(0.1 + still, s.elbow * (1 + 0.4 * arms), m.move),
  };
}

/** Radians of phase for one second at this speed, so a foot on the ground stays where it is. */
export function pace(speed: number, m: Mix): number {
  // While setting off the steps are still short, so they are not hurried.
  return Math.min(TURN * 1.9, (Math.PI * speed) / styleOf(m).step);
}

/** The small things people do without thinking. `seconds` is each person's own time, so no two do them together. */

const random = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
const ease = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

const BLINK_EVERY = 3.4;

/** How far the eyes are closed, from 0 to 1. A blink falls faster than it rises, and sometimes comes twice. */
export function blink(seconds: number): number {
  const turn = Math.floor(seconds / BLINK_EVERY);
  const since = seconds - turn * BLINK_EVERY - 0.2 - random(turn) * 2.4;
  const one = (t: number) => (t < 0 || t > 0.24 ? 0 : t < 0.08 ? ease(t / 0.08) : 1 - ease((t - 0.08) / 0.16));
  return Math.max(one(since), random(turn + 0.5) > 0.8 ? one(since - 0.3) : 0);
}

/** Where the eyes wander, from -1 to 1. They jump and then rest, as real eyes do. */
export function glance(seconds: number, seed: number): number {
  const turn = Math.floor(seconds / 1.7);
  const at = (n: number) => (random(n + seed) - 0.5) * 2;
  return at(turn - 1) + (at(turn) - at(turn - 1)) * ease(clamp((seconds - turn * 1.7) / 0.06, 0, 1));
}

/** Which leg carries the weight, from -1 to 1. It rests on one for some seconds, then moves slowly to the other. */
export function lean(seconds: number): number {
  return clamp(Math.sin(seconds * 0.23) * 2.6 + Math.sin(seconds * 0.61) * 0.5, -1, 1);
}

const TURN_LIMIT = 0.95;

/** How far the head turns to look at someone `angle` radians to the side. Nobody looks at what is behind them. */
export function headTurn(angle: number, distance: number): number {
  return Math.abs(angle) > 2.1 || distance > 5 ? 0 : clamp(angle, -TURN_LIMIT, TURN_LIMIT);
}
