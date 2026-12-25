/** The Phase 1 grey test area as plain data. Rendering, physics and tests all read this list. */

export type Vec3 = readonly [number, number, number];
export type BoxKind = 'ground' | 'wall' | 'ramp' | 'stair' | 'platform' | 'crate' | 'solid' | 'barrier';

export interface BoxSpec {
  id: string;
  kind: BoxKind;
  position: Vec3;
  /** Euler rotation in radians, XYZ order. */
  rotation: Vec3;
  /** Full width, height and depth in metres. */
  size: Vec3;
}

export interface SignSpec {
  text: string;
  position: Vec3;
}

export const SPAWN: Vec3 = [0, 0.05, 8];
export const HALF_EXTENT = 30;
/** Clear height inside the crouch tunnel. Lower than standing height, higher than crouching height. */
export const TUNNEL_CLEARANCE = 1.3;

const NO_ROTATION: Vec3 = [0, 0, 0];

function box(id: string, kind: BoxKind, position: Vec3, size: Vec3, rotation = NO_ROTATION): BoxSpec {
  return { id, kind, position, size, rotation };
}

/** A ramp whose low edge sits on the ground at `z` and which climbs towards -Z, with a platform behind it. */
function ramp(id: string, x: number, z: number, degrees: number, rise: number): BoxSpec[] {
  const angle = (degrees * Math.PI) / 180;
  const run = rise / Math.tan(angle);
  const thickness = 0.4;
  const width = 3;
  const platformDepth = 3;
  return [
    box(
      id,
      'ramp',
      [x, rise / 2 - (Math.cos(angle) * thickness) / 2, z - run / 2 - (Math.sin(angle) * thickness) / 2],
      [width, thickness, Math.hypot(rise, run)],
      [angle, 0, 0],
    ),
    box(`${id}-platform`, 'platform', [x, rise / 2, z - run - platformDepth / 2], [width, rise, platformDepth]),
  ];
}

function stairs(id: string, x: number, z: number, count: number, rise: number, run: number): BoxSpec[] {
  const steps = Array.from({ length: count }, (_, i) => {
    const height = rise * (i + 1);
    return box(`${id}-${i}`, 'stair', [x, height / 2, z - run * (i + 0.5)], [3, height, run]);
  });
  const top = rise * count;
  return [...steps, box(`${id}-platform`, 'platform', [x, top / 2, z - run * count - 2], [3, top, 4])];
}

/** A roofed room with one doorway on its south side. */
function room(id: string, x: number, z: number): BoxSpec[] {
  const [w, h, d, t] = [8, 3, 6, 0.2];
  const [doorW, doorH] = [1.2, 2.1];
  const side = (w - doorW) / 2;
  return [
    box(`${id}-west`, 'wall', [x - w / 2, h / 2, z - d / 2], [t, h, d]),
    box(`${id}-east`, 'wall', [x + w / 2, h / 2, z - d / 2], [t, h, d]),
    box(`${id}-north`, 'wall', [x, h / 2, z - d], [w + t, h, t]),
    box(`${id}-south-left`, 'wall', [x - doorW / 2 - side / 2, h / 2, z], [side, h, t]),
    box(`${id}-south-right`, 'wall', [x + doorW / 2 + side / 2, h / 2, z], [side, h, t]),
    box(`${id}-lintel`, 'wall', [x, (h + doorH) / 2, z], [doorW, h - doorH, t]),
    box(`${id}-roof`, 'wall', [x, h + t / 2, z - d / 2], [w + t, t, d + t]),
  ];
}

function crate(id: string, x: number, y: number, z: number): BoxSpec {
  return box(id, 'crate', [x, y, z], [0.8, 0.8, 0.8]);
}

const E = HALF_EXTENT;

export const BOXES: readonly BoxSpec[] = [
  box('ground', 'ground', [0, -0.5, 0], [E * 2, 1, E * 2]),
  box('edge-north', 'wall', [0, 2, -E], [E * 2, 4, 1]),
  box('edge-south', 'wall', [0, 2, E], [E * 2, 4, 1]),
  box('edge-west', 'wall', [-E, 2, 0], [1, 4, E * 2]),
  box('edge-east', 'wall', [E, 2, 0], [1, 4, E * 2]),

  ...ramp('ramp-15', -20, -6, 15, 1.5),
  ...ramp('ramp-30', -15, -6, 30, 2),
  ...ramp('ramp-45', -10, -6, 45, 2),
  ...ramp('ramp-60', -5, -6, 60, 2.5),
  ...stairs('stairs', 4, -6, 12, 0.18, 0.3),
  ...room('room', 16, -6),
  box('bench', 'platform', [18, 0.45, -11.4], [2, 0.9, 0.8]),

  box('tunnel-left', 'wall', [15.2, 1, 5], [0.2, 2, 5]),
  box('tunnel-right', 'wall', [16.8, 1, 5], [0.2, 2, 5]),
  box('tunnel-roof', 'wall', [16, TUNNEL_CLEARANCE + 0.35, 5], [1.4, 0.7, 5]),

  box('gap-left', 'wall', [21.45, 1.5, 5], [0.2, 3, 6]),
  box('gap-right', 'wall', [22.55, 1.5, 5], [0.2, 3, 6]),

  box('corner-left', 'wall', [-20, 1.5, 8], [6, 3, 0.3], [0, 0.6, 0]),
  box('corner-right', 'wall', [-15.4, 1.5, 8], [6, 3, 0.3], [0, -0.6, 0]),

  crate('crate-1', -7, 0.4, 5),
  crate('crate-2', -6, 0.4, 5),
  crate('crate-3', -5, 0.4, 5),
  crate('crate-4', -6.5, 1.21, 5),
  crate('crate-5', -5.5, 1.21, 5),
];

export const SIGNS: readonly SignSpec[] = [
  { text: '15° ramp', position: [-20, 2.6, -5.4] },
  { text: '30° ramp', position: [-15, 2.9, -5.4] },
  { text: '45° ramp', position: [-10, 2.9, -5.4] },
  { text: '60° too steep', position: [-5, 3.4, -5.4] },
  { text: 'Stairs', position: [4, 3.2, -5.4] },
  { text: 'Doorway', position: [16, 2.6, -5.8] },
  { text: 'Crouch here', position: [16, 2.5, 7.6] },
  { text: 'Tight gap', position: [22, 3.4, 8.1] },
  { text: 'Crates', position: [-6, 2.4, 5] },
];
