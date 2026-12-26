import { BoxGeometry, type BufferGeometry, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Path, Shape, TorusGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GlowPoint } from '../world/Glows';
import { type Nodes, PALETTE } from '../world/models';
import { type CarPart, SEE_THROUGH, merge, only, solid as solidParts, take } from './carModel';
import { SPECS, type VehicleKind } from './specs';

/** What each vehicle looks like. The front faces -Z, and y = 0 is the road. */

type Point = readonly [z: number, y: number];
type Vec = readonly [number, number, number];

/** The parts that need a material of their own. Everything of one vehicle kind is shared by all of that kind. */
export interface VehicleShapes {
  paint: BufferGeometry;
  glass: BufferGeometry;
  rest: BufferGeometry;
  head: BufferGeometry;
  tail: BufferGeometry;
}

interface Look {
  /** Halo round the left headlight and the tail lights, and round the right headlight, which can break. */
  glows: readonly GlowPoint[];
  rightGlow: readonly GlowPoint[];
  /** Middle of the right headlight, covered over when it breaks. */
  rightLamp: Vec;
}

function look(headX: number, headY: number, headZ: number, tailX: number, tailY: number, tailZ: number): Look {
  const head = { size: 1.5, colour: '#ffe9c0' };
  const tail = { size: 0.7, colour: '#ff2010' };
  return {
    glows: [
      { at: [-headX, headY, headZ - 0.13], ...head },
      { at: [-tailX, tailY, tailZ + 0.11], ...tail },
      { at: [tailX, tailY, tailZ + 0.11], ...tail },
    ],
    rightGlow: [{ at: [headX, headY, headZ - 0.13], ...head }],
    rightLamp: [headX, headY, headZ],
  };
}

export const LOOKS: Record<VehicleKind, Look> = {
  saloon: look(0.64, 0.634, -2.14, 0.68, 0.825, 2.14),
  van: look(0.74, 0.84, -2.61, 0.86, 1.05, 2.6),
  coupe: look(0.64, 0.56, -2.2, 0.55, 0.72, 2.21),
};

/** Tinted windows. They do not hide what is behind them from things drawn later. */
export const GLASS = { vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.05, metalness: 0.2 } as const;
/** Before every other see-through thing, so glass never darkens a lamp glow, a spark or rain in front of it. */
export const GLASS_ORDER = -1;
/** The bodywork is a thin skin: its inside shows through the windows, and both of its sides block the light. */
export const SKIN = { side: DoubleSide, shadowSide: DoubleSide } as const;

/** Paints a shape one colour, and leaves only what the materials use. */
function painted(g: BufferGeometry, colour: string): BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  if (flat !== g) g.dispose();
  flat.deleteAttribute('uv');
  flat.clearGroups();
  const c = new Color(colour);
  const n = flat.getAttribute('position').count;
  const colours = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colours, i * 3);
  flat.setAttribute('color', new Float32BufferAttribute(colours, 3));
  return flat;
}

function box([x, y, z]: Vec, [w, h, d]: Vec, colour: string, tilt = 0): BufferGeometry {
  return painted(new BoxGeometry(w, h, d).applyMatrix4(new Matrix4().makeRotationX(tilt).setPosition(x, y, z)), colour);
}

const pair = (at: Vec, size: Vec, colour: string, tilt = 0) => [box(at, size, colour, tilt), box([-at[0], at[1], at[2]], size, colour, tilt)];

/** A box with soft edges, for the parts people see up close. */
function soft([x, y, z]: Vec, [w, h, d]: Vec, colour: string, tilt = 0): BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * 0.35);
  return painted(g.applyMatrix4(new Matrix4().makeRotationX(tilt).setPosition(x, y, z)), colour);
}

const softPair = (at: Vec, size: Vec, colour: string, tilt = 0) => [soft(at, size, colour, tilt), soft([-at[0], at[1], at[2]], size, colour, tilt)];

/** Raised lips round the four wheel openings. */
function arches(kind: 'van' | 'coupe', x: number, gap: number, colour: string): BufferGeometry[] {
  const { wheels, wheelRadius } = SPECS[kind];
  return [wheels[0][2], wheels[2][2]].flatMap((z) =>
    [-x, x].map((side) => painted(new TorusGeometry(wheelRadius + gap, 0.025, 5, 14, Math.PI).rotateY(Math.PI / 2).translate(side, wheelRadius, z), colour)),
  );
}

/** An exhaust pipe with a dark opening, pointing backwards. */
function exhaust(x: number, y: number, z: number): BufferGeometry[] {
  const pipe = (r: number, length: number, colour: string, back: number) => painted(new CylinderGeometry(r, r, length, 12).rotateX(Math.PI / 2).translate(x, y, back), colour);
  return [pipe(0.04, 0.2, chrome, z), pipe(0.03, 0.01, trim, z + 0.1)];
}

/** Dark letters on a number plate. */
const letters = (y: number, z: number) => [-0.19, -0.127, -0.064, 0.064, 0.127, 0.19].map((x) => box([x, y, z], [0.034, 0.065, 0.006], trim));

/** A side view made solid, `width` metres across. With `arches`, wheel openings are cut from its underside. */
function solid(outline: readonly Point[], width: number, colour: string, arches?: { floor: number; radius: number; hub: number; at: readonly number[] }): BufferGeometry {
  const s = new Shape();
  outline.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
  if (arches) {
    // Along the underside from the back to the front.
    const { floor, radius, hub, at } = arches;
    const angle = Math.asin((floor - hub) / radius);
    for (const z of [...at].sort((a, b) => b - a)) {
      s.lineTo(z + Math.cos(angle) * radius, floor);
      s.absarc(z, hub, radius, angle, Math.PI - angle, false);
    }
  }
  s.closePath();
  const bevel = 0.04;
  const g = new ExtrudeGeometry(s, { depth: width - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, bevel - width / 2);
  g.rotateY(-Math.PI / 2);
  return painted(g, colour);
}

/** One side of a cab, `thick` metres deep and with its outer face at `x`, with a window cut out of it. */
function cabSide(outline: readonly Point[], window: readonly Point[], x: number, thick: number, colour: string): BufferGeometry {
  const s = new Shape();
  outline.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
  s.closePath();
  const hole = new Path();
  window.forEach(([z, y], i) => (i ? hole.lineTo(z, y) : hole.moveTo(z, y)));
  hole.closePath();
  s.holes.push(hole);
  const g = new ExtrudeGeometry(s, { depth: thick, bevelEnabled: false });
  // The depth now runs from right to left.
  return painted(g.rotateY(-Math.PI / 2).translate(x > 0 ? x : x + thick, 0, 0), colour);
}

/** A steering wheel in front of the left seat. */
const steering = ([x, y, z]: Vec, radius: number, tilt: number) => painted(new TorusGeometry(radius, 0.014, 4, 14).rotateX(tilt).translate(x, y, z), trim);

/** Leans the sides of a cabin inwards towards its roof. */
function taper(g: BufferGeometry, from: number, to: number, narrow: number): BufferGeometry {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - narrow * Math.min(1, Math.max(0, (p.getY(i) - from) / (to - from)))));
  g.computeVertexNormals();
  return g;
}

function join(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('Could not build a vehicle');
  for (const p of parts) p.dispose();
  return merged;
}

/** Inside a cabin: the floor and lining, and the seats. */
const LINING = '#101214';
const SEAT = '#2b2a2c';

const { trim, chrome, glass, white, headlight, taillight } = PALETTE as Record<'trim' | 'chrome' | 'glass' | 'white' | 'headlight' | 'taillight', string>;

/** A tall works van, with a short nose, an open cab and a blank box behind the doors. */
function van(): VehicleShapes {
  const paint = '#a9a38c';
  const { wheels, wheelRadius } = SPECS.van;
  const screen = Math.atan2(0.72, 0.86);
  return {
    paint: join([
      solid([[-2.5, 0.42], [-2.62, 0.62], [-2.6, 1.0], [-2.3, 1.2], [-2.24, 1.27], [-0.6, 1.27], [-0.6, 2.16], [2.5, 2.16], [2.6, 2.06], [2.6, 0.42]], 1.96, paint, {
        floor: 0.42, radius: wheelRadius + 0.08, hub: wheelRadius, at: [wheels[0][2], wheels[2][2]],
      }),
      // The roof of the cab, and its sides, whose front edges hold the windscreen.
      solid([[-1.63, 2], [-1.58, 2.06], [-1.36, 2.16], [-0.45, 2.16], [-0.45, 2]], 1.96, paint),
      ...[-0.98, 0.98].map((x) =>
        cabSide([[-2.3, 1.2], [-0.5, 1.2], [-0.5, 2.1], [-1.55, 2.1]], [[-1.44, 1.38], [-1.44, 1.86], [-0.66, 1.86], [-0.66, 1.38]], x, 0.15, paint),
      ),
      ...softPair([1.07, 1.3, -1.72], [0.16, 0.28, 0.12], paint),
      ...arches('van', 0.97, 0.09, paint),
    ]),
    glass: join([
      box([0, 1.64, -1.955], [1.66, 0.96, 0.03], glass, screen),
      ...pair([0.975, 1.62, -1.05], [0.03, 0.5, 0.8], glass),
      ...pair([0.42, 1.65, 2.6], [0.6, 0.5, 0.05], glass),
    ]),
    rest: join([
      // The cab: floor, wall behind the seats, dashboard, wheel and seats. Dark boards stand behind the rear windows.
      box([0, 1.27, -1.38], [1.64, 0.03, 1.54], LINING),
      box([0, 1.63, -0.625], [1.64, 0.74, 0.03], LINING),
      box([0, 1.99, -1.1], [1.64, 0.02, 0.94], LINING),
      soft([0, 1.32, -1.86], [1.62, 0.14, 0.42], trim),
      steering([-0.42, 1.44, -1.5], 0.17, -0.9),
      ...softPair([0.42, 1.5, -0.84], [0.5, 0.48, 0.14], SEAT, 0.12),
      ...softPair([0.42, 1.8, -0.8], [0.26, 0.13, 0.09], SEAT, 0.12),
      ...pair([0.42, 1.65, 2.6], [0.6, 0.5, 0.024], LINING),
      soft([0, 0.52, -2.6], [1.94, 0.24, 0.18], trim),
      soft([0, 0.5, 2.6], [1.94, 0.2, 0.18], trim),
      soft([0, 0.84, -2.62], [1.0, 0.22, 0.06], trim),
      ...[0.77, 0.84, 0.91].map((y) => box([0, y, -2.655], [0.92, 0.018, 0.012], chrome)),
      ...softPair([0.74, 0.84, -2.59], [0.38, 0.28, 0.06], trim),
      ...softPair([0.86, 0.72, 2.6], [0.14, 0.16, 0.05], white),
      ...softPair([1.07, 1.3, -1.655], [0.13, 0.23, 0.02], chrome),
      // Door edges, hinges, handles and the rear step.
      ...pair([0.985, 1.25, -1.5], [0.015, 1.1, 0.015], trim),
      ...pair([0.985, 1.25, -0.6], [0.015, 1.5, 0.015], trim),
      ...pair([0.985, 1.98, -0.27], [0.015, 0.015, 0.66], trim),
      ...softPair([0.99, 1.2, 0.2], [0.04, 0.05, 0.2], trim),
      ...softPair([0.1, 1.15, 2.62], [0.05, 0.2, 0.04], chrome),
      ...[0.75, 1.3, 1.85].flatMap((y) => softPair([0.94, y, 2.61], [0.08, 0.1, 0.04], trim)),
      soft([0, 0.36, 2.66], [1.3, 0.05, 0.2], chrome),
      // Wipers, resting on the bottom of the windscreen.
      ...pair([0.4, 1.33, -2.235], [0.62, 0.02, 0.025], trim, screen),
      ...exhaust(-0.6, 0.32, 2.62),
      ...letters(0.55, -2.7),
      ...letters(0.8, 2.62),
      box([0, 0.55, 0], [1.3, 0.5, 4.9], trim),
      ...pair([0.985, 0.95, 0.35], [0.025, 0.16, 3.7], '#33505e'),
      ...softPair([0.99, 1.2, -0.76], [0.04, 0.05, 0.2], trim),
      ...pair([0.985, 1.45, 0.05], [0.015, 1.2, 0.015], trim),
      box([0, 1.35, 2.605], [0.02, 1.5, 0.02], trim),
      ...pair([0.72, 2.2, 0.6], [0.05, 0.07, 3.4], trim),
      ...[-0.8, 0.6, 2].map((z) => box([0, 2.24, z], [1.5, 0.04, 0.06], trim)),
      box([0, 0.55, -2.69], [0.5, 0.11, 0.012], white),
      box([0, 0.8, 2.61], [0.5, 0.11, 0.012], white),
    ]),
    head: join(softPair([0.74, 0.84, -2.61], [0.3, 0.2, 0.09], headlight)),
    tail: join(softPair([0.86, 1.05, 2.6], [0.14, 0.42, 0.07], taillight)),
  };
}

/** A low wedge with a dark cabin set well back. */
function coupe(): VehicleShapes {
  const paint = '#7d1a17';
  const { wheels, wheelRadius } = SPECS.coupe;
  return {
    paint: join([
      solid([[-2.18, 0.24], [-2.26, 0.42], [-2.2, 0.62], [-1.5, 0.83], [-0.7, 0.88], [1.5, 0.92], [2.1, 0.9], [2.22, 0.78], [2.2, 0.36], [2.1, 0.24]], 1.84, paint, {
        floor: 0.24, radius: wheelRadius + 0.05, hub: wheelRadius, at: [wheels[0][2], wheels[2][2]],
      }),
      // The roof panel, over a cabin that is all glass.
      taper(solid([[0.06, 1.2], [0.14, 1.235], [0.8, 1.235], [0.96, 1.17], [0.9, 1.15], [0.12, 1.17]], 1.5, paint), 0.84, 1.24, 0.24),
      ...softPair([0.96, 0.95, -0.42], [0.2, 0.12, 0.12], paint),
      soft([0, 1.03, 2.06], [1.56, 0.04, 0.26], paint, 0.12),
      soft([0, 0.86, -1.05], [0.6, 0.07, 0.7], paint, -0.05),
      ...arches('coupe', 0.91, 0.06, paint),
    ]),
    glass: taper(solid([[-0.86, 0.8], [0.08, 1.2], [0.85, 1.21], [1.86, 0.88], [1.86, 0.8]], 1.52, glass), 0.84, 1.24, 0.24),
    rest: join([
      // Under the glass: posts that carry the roof, a dark floor, dashboard, wheel and seats.
      taper(
        join([
          ...pair([0.74, 1, -0.39], [0.06, 1, 0.045], trim, Math.atan2(0.94, 0.4)),
          ...pair([0.74, 1.02, 0.62], [0.06, 0.34, 0.06], trim),
          ...pair([0.74, 1.045, 1.355], [0.06, 1.05, 0.06], trim, -Math.atan2(1.01, 0.33)),
        ]),
        0.84, 1.24, 0.24,
      ),
      solid([[-0.62, 0.6], [-0.62, 0.875], [-0.56, 0.9], [1.5, 0.935], [1.7, 0.92], [1.7, 0.6]], 1.46, LINING),
      soft([0, 0.92, -0.33], [1.26, 0.1, 0.22], trim),
      steering([-0.34, 0.98, -0.08], 0.1, -0.35),
      ...softPair([0.34, 0.98, 0.42], [0.46, 0.2, 0.12], SEAT, 0.25),
      ...softPair([0.34, 1.1, 0.47], [0.24, 0.08, 0.07], SEAT, 0.25),
      soft([0, 0.97, 1.02], [1.05, 0.13, 0.12], SEAT, 0.3),
      soft([0, 0.3, -2.2], [1.64, 0.14, 0.14], trim),
      soft([0, 0.4, 2.2], [1.54, 0.22, 0.1], trim),
      ...[-0.36, -0.12, 0.12, 0.36].map((x) => box([x, 0.27, 2.25], [0.02, 0.14, 0.08], trim)),
      ...softPair([0.64, 0.56, -2.18], [0.48, 0.12, 0.08], trim),
      ...softPair([0.96, 0.95, -0.355], [0.16, 0.09, 0.015], chrome),
      // Door edges, side vents, bonnet slots and wipers.
      ...pair([0.918, 0.58, -0.62], [0.014, 0.5, 0.014], trim),
      ...pair([0.918, 0.58, 0.62], [0.014, 0.5, 0.014], trim),
      ...pair([0.918, 0.34, 0], [0.014, 0.014, 1.24], trim),
      ...[0.5, 0.58, 0.66].flatMap((y) => pair([0.918, y, 0.78], [0.016, 0.03, 0.2], trim)),
      ...[-1.2, -1.05, -0.9].flatMap((z) => pair([0.17, 0.897, z], [0.18, 0.012, 0.05], trim)),
      ...pair([0.33, 0.865, -0.79], [0.56, 0.018, 0.02], trim),
      box([0, 0.915, 1.6], [1.4, 0.012, 0.014], trim),
      ...exhaust(-0.45, 0.33, 2.24),
      ...exhaust(0.45, 0.33, 2.24),
      ...letters(0.4, -2.273),
      ...letters(0.58, 2.233),
      box([0, 0.42, 0], [1.2, 0.36, 4.1], trim),
      ...pair([0.9, 0.24, 0], [0.07, 0.07, 1.75], trim),
      ...pair([0.62, 0.97, 2.06], [0.05, 0.12, 0.1], trim),
      ...pair([0.915, 0.72, 0.42], [0.02, 0.025, 0.16], chrome),
      box([0, 0.4, -2.265], [0.5, 0.1, 0.012], white),
      box([0, 0.58, 2.225], [0.5, 0.11, 0.012], white),
    ]),
    head: join(softPair([0.64, 0.56, -2.2], [0.4, 0.07, 0.1], headlight)),
    tail: join([soft([0, 0.72, 2.21], [1.5, 0.08, 0.07], taillight)]),
  };
}

/** The saloon from Blender, with all its detail or with few triangles. */
function saloon(model: CarPart): VehicleShapes {
  return {
    paint: merge(take(model, only('paint'))),
    glass: merge(take(model, only(...SEE_THROUGH))),
    rest: merge(take(model, solidParts)),
    head: merge(take(model, only('headlight'))),
    tail: merge(take(model, only('taillight'))),
  };
}

/** A plain wheel for cars that are never seen as close as the player's: the same size as the Blender wheel, with far fewer triangles. */
export function lightWheel(): BufferGeometry {
  const turned = (radius: number, width: number, sides: number, colour: string) => painted(new CylinderGeometry(radius, radius, width, sides).rotateZ(Math.PI / 2), colour);
  return join([
    turned(SPECS.saloon.wheelRadius, 0.215, 20, PALETTE.rubber!),
    turned(0.21, 0.228, 14, trim),
    turned(0.05, 0.25, 8, chrome),
    // Spokes, so the turning shows.
    ...[0, 1, 2].map((i) => painted(new BoxGeometry(0.24, 0.4, 0.045).rotateX((i * Math.PI) / 3), chrome)),
  ]);
}

/** The shapes of each kind. The saloon has a second set, for the one the player drives. */
const built = new Map<VehicleKind | 'detailed', VehicleShapes>();
const users = new Map<VehicleKind, number>();

function once(key: VehicleKind | 'detailed', make: () => VehicleShapes): VehicleShapes {
  let shapes = built.get(key);
  if (!shapes) built.set(key, (shapes = make()));
  return shapes;
}

/** Shapes for traffic and for cars far away. The saloon does not need the nodes: it has a file of its own. */
export function vehicleShapes(_nodes: Nodes, kind: VehicleKind): VehicleShapes {
  return once(kind, () => (kind === 'saloon' ? saloon('carLight') : kind === 'van' ? van() : coupe()));
}

/** Shapes to look at from close by. Only the saloon has more detail there. */
export function detailedShapes(nodes: Nodes, kind: VehicleKind): VehicleShapes {
  return kind === 'saloon' ? once('detailed', () => saloon('car')) : vehicleShapes(nodes, kind);
}

/** Counts who is using a shape. When the last one goes, it leaves the graphics card. Drawing it again sends it back. */
export function holdShapes(kind: VehicleKind): () => void {
  users.set(kind, (users.get(kind) ?? 0) + 1);
  return () => {
    const left = users.get(kind)! - 1;
    users.set(kind, left);
    if (left > 0) return;
    for (const shapes of [built.get(kind), kind === 'saloon' ? built.get('detailed') : undefined]) {
      if (shapes) for (const g of Object.values(shapes) as BufferGeometry[]) g.dispose();
    }
  };
}

/** Pushes the ends and sides of the bodywork in, unevenly. Works from the undamaged shape, so it can be repeated. */
export function dent(from: BufferGeometry, into: BufferGeometry, damage: number, length: number): void {
  const p = from.getAttribute('position');
  const n = from.getAttribute('normal');
  const outP = into.getAttribute('position');
  const outN = into.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    // Nothing in the middle of the car, most at the two ends.
    const end = Math.max(0, Math.abs(z) / length - 0.45) / 0.55;
    const a = Math.sin(x * 5.1 + y * 7.3 + z * 1.7);
    const b = Math.sin(x * 9.7 - y * 4.1 + z * 6.3 + 1);
    const deep = damage * (0.1 * end * (1 + 0.8 * a) + 0.018 * b);
    outP.setXYZ(i, x * (1 - 0.35 * deep), y - deep * 0.5 * b, z - Math.sign(z) * deep);
    const nx = n.getX(i) + damage * end * 0.45 * b;
    const ny = n.getY(i) + damage * end * 0.35 * a;
    const nz = n.getZ(i);
    const l = Math.hypot(nx, ny, nz) || 1;
    outN.setXYZ(i, nx / l, ny / l, nz / l);
  }
  outP.needsUpdate = true;
  outN.needsUpdate = true;
}
