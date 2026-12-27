import type { BoxSpec, Vec3 } from './testArea';

/**
 * Visakhapatnam as plain data: five districts of grey boxes, the roads between them and the storm tunnels below.
 * Physics, drawing, the map and the tests all read this file. North is -Z, and the bay lies north of z = 0.
 * Pier 9 sits at the same coordinates as in the mission level, so the two can be joined later.
 */

export const DISTRICTS = ['harbour', 'old-town', 'docklands', 'civic', 'heights', 'tunnels'] as const;
export type DistrictId = (typeof DISTRICTS)[number];

export const DISTRICT_NAMES: Record<DistrictId, string> = {
  harbour: 'Harbour',
  'old-town': 'Old Town',
  docklands: 'Gajuwaka',
  civic: 'Siripuram',
  heights: 'Kailasagiri',
  tunnels: 'Storm tunnels',
};

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** The walls round the city. The north side is the quay. */
export const CITY: Rect = { x0: -394, z0: 0, x1: 394, z1: 794 };
/** Middle lines of the roads running north to south, and west to east. */
export const XS = [-380, -285, -190, -95, 0, 95, 190, 285, 380] as const;
export const ZS = [50, 141, 232, 323, 414, 505, 596, 687, 778] as const;
export const ROAD_HALF = 5;
/** From the middle of the road to the back of the pavement. */
export const PAVEMENT = 8;

const COLUMNS = XS.length;

/** Repeatable random numbers from a seed. */
function random(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- hill

export const HILL = { x: -237.5, z: 641.5, radius: 150, height: 22 } as const;
/** The only ground that is not flat. */
export const HILL_AREA: Rect = { x0: CITY.x0, z0: 485, x1: -80, z1: CITY.z1 };

/** Height of the ground above sea-front level. */
export function heightAt(x: number, z: number): number {
  const t = 1 - Math.hypot(x - HILL.x, z - HILL.z) / HILL.radius;
  return t <= 0 ? 0 : HILL.height * t * t * (3 - 2 * t);
}

/** The hill as triangles, for both physics and drawing, so wheels touch exactly what is seen. */
export const TERRAIN = (() => {
  const step = 6;
  const { x0, z0, x1, z1 } = HILL_AREA;
  const nx = Math.ceil((x1 - x0) / step);
  const nz = Math.ceil((z1 - z0) / step);
  const vertices = new Float32Array((nx + 1) * (nz + 1) * 3);
  const indices = new Uint32Array(nx * nz * 6);
  let v = 0;
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx;
      const z = z0 + ((z1 - z0) * j) / nz;
      vertices[v++] = x;
      vertices[v++] = heightAt(x, z);
      vertices[v++] = z;
    }
  }
  let n = 0;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const c = a + nx + 1;
      for (const k of [a, c, a + 1, a + 1, c, c + 1]) indices[n++] = k;
    }
  }
  return { vertices, indices };
})();

// ---------------------------------------------------------------- roads

export interface RoadNode {
  x: number;
  y: number;
  z: number;
}
export interface RoadEdge {
  a: number;
  b: number;
  length: number;
  /** Part of the storm tunnels. */
  under: boolean;
}

/** Grid roads left out, to make bigger blocks: goods yards, a plaza and the slopes of the hill. */
const CLOSED = new Set(['v1,0', 'v2,5', 'h0,7', 'v1,7', 'v6,6', 'v7,0']);

/** True when a road runs south from crossing (i, j). */
export const hasSouth = (i: number, j: number) => j >= 0 && j < ZS.length - 1 && !CLOSED.has(`v${i},${j}`);
/** True when a road runs east from crossing (i, j). */
export const hasEast = (i: number, j: number) => i >= 0 && i < XS.length - 1 && !CLOSED.has(`h${i},${j}`);

export const TUNNEL = { depth: 8, halfWidth: 4.5, height: 5 } as const;
export const CHAMBER = { x: 47.5, z: 277.5, half: 18, height: 6.4 } as const;

interface Portal {
  /** Direction of travel going down. */
  dx: number;
  dz: number;
  /** Top and bottom of the ramp. */
  top: readonly [number, number];
  foot: readonly [number, number];
  /** Where the way in meets a road. */
  road: readonly [number, number];
  /** The grid road that is split there. */
  splits: 'v' | 'h';
  i: number;
  j: number;
}

/** The three ways into the tunnels: Harbour, Old Town and Gajuwaka. */
export const PORTALS: readonly Portal[] = [
  { dx: 0, dz: 1, top: [47.5, 60], foot: [47.5, 112], road: [47.5, 50], splits: 'h', i: 4, j: 0 },
  { dx: 1, dz: 0, top: [-180, 277.5], foot: [-128, 277.5], road: [-190, 277.5], splits: 'v', i: 2, j: 2 },
  { dx: -1, dz: 0, top: [275, 277.5], foot: [223, 277.5], road: [285, 277.5], splits: 'v', i: 7, j: 2 },
];

export const { NODES, EDGES } = (() => {
  const nodes: RoadNode[] = ZS.flatMap((z) => XS.map((x) => ({ x, y: heightAt(x, z), z })));
  const edges: RoadEdge[] = [];
  const join = (a: number, b: number, under = false) => {
    const p = nodes[a]!;
    const q = nodes[b]!;
    edges.push({ a, b, under, length: Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) });
  };
  const add = (x: number, y: number, z: number) => nodes.push({ x, y, z }) - 1;
  const split = (kind: 'v' | 'h', i: number, j: number) => PORTALS.findIndex((p) => p.splits === kind && p.i === i && p.j === j);
  const mouths = PORTALS.map((p) => add(p.road[0], 0, p.road[1]));
  for (let j = 0; j < ZS.length; j++) {
    for (let i = 0; i < COLUMNS; i++) {
      const here = j * COLUMNS + i;
      for (const [open, kind, there] of [[hasEast(i, j), 'h', here + 1], [hasSouth(i, j), 'v', here + COLUMNS]] as const) {
        if (!open) continue;
        const portal = split(kind, i, j);
        if (portal < 0) join(here, there);
        else {
          join(here, mouths[portal]!);
          join(mouths[portal]!, there);
        }
      }
    }
  }
  const centre = add(CHAMBER.x, -TUNNEL.depth, CHAMBER.z);
  PORTALS.forEach((p, i) => {
    const top = add(p.top[0], 0, p.top[1]);
    const foot = add(p.foot[0], -TUNNEL.depth, p.foot[1]);
    join(mouths[i]!, top);
    join(top, foot, true);
    join(foot, centre, true);
  });
  return { NODES: nodes as readonly RoadNode[], EDGES: edges as readonly RoadEdge[] };
})();

// ---------------------------------------------------------------- districts

/** The block between grid roads (i, j) and (i + 1, j + 1). Row -1 is the strip along the quay. */
function blockDistrict(i: number, j: number): Exclude<DistrictId, 'tunnels'> {
  if (i >= 5) return j >= 4 ? 'civic' : 'docklands';
  if (j >= 5) return i >= 4 ? 'civic' : 'heights';
  return j >= 2 ? 'old-town' : 'harbour';
}

/** Index of the block that holds a coordinate. Places outside the grid count as its nearest block. */
function blockIndex(lines: readonly number[], v: number): number {
  let k = 0;
  while (k < lines.length - 2 && v >= lines[k + 1]!) k++;
  return k;
}

export function districtAt(x: number, y: number, z: number): DistrictId {
  if (y < -2) return 'tunnels';
  return blockDistrict(blockIndex(XS, x), z < ZS[0] ? -1 : blockIndex(ZS, z));
}

export function blockColourIndex(i: number, j: number): number {
  return DISTRICTS.indexOf(blockDistrict(i, j));
}

// ---------------------------------------------------------------- landmarks

export interface Part {
  x: number;
  /** Height of the underside. */
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  colour: string;
}

export interface Landmark {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  z: number;
  /** Kept free of other buildings, as half the side of a square. */
  clear: number;
  /** The light at the top, in a different colour for each district. */
  light: { y: number; colour: string };
  parts: readonly Part[];
}

type Raw = readonly [x: number, y: number, z: number, w: number, h: number, d: number];

function landmark(l: Omit<Landmark, 'parts'>, colour: string, raw: readonly Raw[]): Landmark {
  const base = heightAt(l.x, l.z);
  return { ...l, parts: raw.map(([x, y, z, w, h, d]) => ({ x: l.x + x, y: base + y, z: l.z + z, w, h, d, colour })) };
}

const HILL_TOP = heightAt(HILL.x, HILL.z);

export const LANDMARKS: readonly Landmark[] = [
  landmark({ id: 'harbour-light', name: "Dolphin's Nose light", district: 'harbour', x: -142.5, z: 20, clear: 16, light: { y: 43.5, colour: '#fff0c0' } }, '#b9bcbb', [
    [0, 0, 0, 14, 3, 14], [0, 3, 0, 9, 20, 9], [0, 23, 0, 7, 16, 7], [0, 39, 0, 10, 1, 10], [0, 40, 0, 5, 6, 5], [0, 46, 0, 2, 3, 2],
  ]),
  landmark({ id: 'clock-tower', name: 'Old Town clock tower', district: 'old-town', x: -47.5, z: 368.5, clear: 27, light: { y: 47, colour: '#ffb055' } }, '#8d8071', [
    [0, 0, 8, 18, 16, 34], [0, 0, -16, 12, 52, 12], [0, 52, -16, 9, 6, 9], [0, 58, -16, 5.5, 6, 5.5], [0, 64, -16, 2, 7, 2],
  ]),
  landmark({ id: 'gantry', name: 'Gajuwaka gantry crane', district: 'docklands', x: 332.5, z: 186.5, clear: 34, light: { y: 60, colour: '#ff3a1c' } }, '#a5732f', [
    [-10, 0, -8, 2.4, 42, 2.4], [10, 0, -8, 2.4, 42, 2.4], [-10, 0, 8, 2.4, 42, 2.4], [10, 0, 8, 2.4, 42, 2.4],
    [0, 20, -8, 20, 2, 1.6], [0, 20, 8, 20, 2, 1.6], [0, 42, 0, 24, 4, 20], [0, 46, 0, 5, 14, 5], [0, 46, -14, 4, 3, 60],
  ]),
  landmark({ id: 'police-hq', name: 'Police headquarters', district: 'civic', x: 142.5, z: 641.5, clear: 33, light: { y: 88, colour: '#5c8dff' } }, '#6f7c8b', [
    [0, 0, 0, 52, 10, 46], [0, 10, 0, 26, 66, 24], [0, 76, 0, 18, 9, 16], [0, 85, 0, 1.2, 12, 1.2],
  ]),
  landmark({ id: 'mast', name: 'Kailasagiri radio mast', district: 'heights', x: HILL.x, z: HILL.z, clear: 20, light: { y: HILL_TOP + 62, colour: '#ff4a8a' } }, '#9aa3a8', [
    [0, -3, 0, 16, 8, 16], [0, 5, 0, 5, 18, 5], [0, 23, 0, 3, 20, 3], [0, 43, 0, 1.6, 22, 1.6], [0, 38, 0, 9, 0.6, 9], [0, 52, 0, 6, 0.6, 6],
  ]),
];

// ---------------------------------------------------------------- buildings

export interface Building extends Part {
  district: DistrictId;
}

interface Style {
  /** Lots across and down each block, and the gap between buildings. */
  lots: readonly [number, number];
  gap: number;
  /** How much of its lot a building fills. */
  fill: number;
  low: number;
  high: number;
  /** Chance that a lot stays empty. */
  empty: number;
  colours: readonly string[];
}

const STYLES: Record<Exclude<DistrictId, 'tunnels'>, Style> = {
  harbour: { lots: [2, 2], gap: 9, fill: 0.95, low: 6, high: 11, empty: 0.2, colours: ['#6f7d86', '#7b858b', '#66727c'] },
  'old-town': { lots: [4, 4], gap: 3.6, fill: 1, low: 8, high: 17, empty: 0.12, colours: ['#83776b', '#8c7f70', '#776d64', '#8a7a72'] },
  docklands: { lots: [2, 1], gap: 14, fill: 0.95, low: 8, high: 13, empty: 0.15, colours: ['#75706a', '#6b6f70', '#7d7468'] },
  civic: { lots: [2, 2], gap: 8, fill: 1, low: 16, high: 42, empty: 0.08, colours: ['#747d89', '#808995', '#69727f'] },
  heights: { lots: [3, 2], gap: 9, fill: 0.72, low: 5, high: 8.5, empty: 0.12, colours: ['#8b9089', '#969a92', '#7f877f'] },
};

const overlaps = (a: Rect, b: Rect, room = 0) => a.x0 < b.x1 + room && a.x1 > b.x0 - room && a.z0 < b.z1 + room && a.z1 > b.z0 - room;
const around = (x: number, z: number, hx: number, hz = hx): Rect => ({ x0: x - hx, z0: z - hz, x1: x + hx, z1: z + hz });

/** The open cuts of the three ramps. */
export const HOLES: readonly Rect[] = PORTALS.map((p) => ({
  x0: Math.min(p.top[0], p.foot[0]) - (p.dz ? TUNNEL.halfWidth : 0),
  x1: Math.max(p.top[0], p.foot[0]) + (p.dz ? TUNNEL.halfWidth : 0),
  z0: Math.min(p.top[1], p.foot[1]) - (p.dx ? TUNNEL.halfWidth : 0),
  z1: Math.max(p.top[1], p.foot[1]) + (p.dx ? TUNNEL.halfWidth : 0),
}));

/** The yard and pier of the mission level. Kept open. */
const PIER_YARD: Rect = { x0: -36, z0: -70, x1: 36, z1: 42 };
const KEEP_CLEAR: readonly Rect[] = [PIER_YARD, ...LANDMARKS.map((l) => around(l.x, l.z, l.clear))];
const isFree = (r: Rect) => !KEEP_CLEAR.some((k) => overlaps(r, k)) && !HOLES.some((h) => overlaps(r, h, 4));

export const { BUILDINGS, CONTAINERS } = (() => {
  const buildings: Building[] = [];
  const containers: Building[] = [];
  const colours = ['#6d3a2c', '#2f5068', '#6a6a3a', '#3c5a47', '#777a7d'];
  const stack = (x: number, z: number, long: boolean, high: number, n: number) => {
    const w = long ? 6.06 : 2.44;
    const d = long ? 2.44 : 6.06;
    if (!isFree(around(x, z, w / 2 + 1, d / 2 + 1))) return;
    const box = { x, y: 0, z, w, h: high * 2.59, d, colour: colours[n % colours.length]!, district: districtAt(x, 0, z) };
    containers.push(box);
  };

  for (let j = -1; j < ZS.length - 1; j++) {
    for (let i = 0; i < COLUMNS - 1; i++) {
      const district = blockDistrict(i, j);
      const style = STYLES[district];
      const next = random(i * 131 + (j + 2) * 7919);
      const area: Rect = {
        x0: XS[i]! + PAVEMENT,
        x1: XS[i + 1]! - PAVEMENT,
        z0: j < 0 ? 15 : ZS[j]! + PAVEMENT,
        z1: j < 0 ? ZS[0] - PAVEMENT : ZS[j + 1]! - PAVEMENT,
      };
      const [nx, nz] = j < 0 ? [2, 1] : style.lots;
      const w = (area.x1 - area.x0 - style.gap * (nx - 1)) / nx;
      const d = (area.z1 - area.z0 - style.gap * (nz - 1)) / nz;
      for (let b = 0; b < nz; b++) {
        for (let a = 0; a < nx; a++) {
          const [skip, tall, wide, deep, tint] = [next(), next(), next(), next(), next()];
          if (skip < style.empty) continue;
          const bw = w * style.fill * (0.82 + 0.18 * wide);
          const bd = d * style.fill * (0.82 + 0.18 * deep);
          const x = area.x0 + a * (w + style.gap) + w / 2;
          const z = area.z0 + b * (d + style.gap) + d / 2;
          if (!isFree(around(x, z, bw / 2, bd / 2))) continue;
          const corners = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => heightAt(x + (sx * bw) / 2, z + (sz * bd) / 2)));
          const top = Math.max(heightAt(x, z), ...corners);
          // On the hill, walls carry on down into the slope.
          const y = Math.min(...corners) - (top > 0 ? 1 : 0);
          const h = top - y + style.low + (style.high - style.low) * tall ** 1.4;
          buildings.push({ x, y, z, w: bw, h, d: bd, district, colour: style.colours[Math.floor(tint * style.colours.length)]! });
        }
      }
    }
  }
  // Containers stand where grid roads were left out, and along the Gajuwaka quay.
  for (let n = 0; n < 9; n++) {
    for (const [side, x] of [278, 282, 288, 292].entries()) stack(x, 64 + n * 7.6, false, 1 + ((n * 5 + side * 3) % 3), n + side);
    if (n % 3 !== 2) stack(-291 + (n % 2) * 12, 66 + n * 7.4, false, 1 + (n % 2), n);
  }
  for (let n = 0; n < 30; n++) stack(104 + n * 9.4, 6.5, true, 1 + ((n * 7) % 3), n);
  return { BUILDINGS: buildings as readonly Building[], CONTAINERS: containers as readonly Building[] };
})();

// ---------------------------------------------------------------- lamps

export interface Lamp {
  x: number;
  y: number;
  z: number;
  /** Direction the arm points, towards the road. */
  dx: number;
  dz: number;
  district: DistrictId;
}

const LAMP_SPACING = 30;

export const LAMPS: readonly Lamp[] = EDGES.filter((e) => !e.under && NODES[e.b]!.y > -1).flatMap((e) => {
  const a = NODES[e.a]!;
  const b = NODES[e.b]!;
  const flat = Math.hypot(b.x - a.x, b.z - a.z);
  const ux = (b.x - a.x) / flat;
  const uz = (b.z - a.z) / flat;
  const count = Math.floor((flat - 20) / LAMP_SPACING) + 1;
  if (flat < 20) return [];
  return Array.from({ length: count }, (_, k): Lamp | null => {
    const along = flat / 2 + (k - (count - 1) / 2) * LAMP_SPACING;
    const side = k % 2 ? 1 : -1;
    const x = a.x + ux * along - uz * side * 6.4;
    const z = a.z + uz * along + ux * side * 6.4;
    if (HOLES.some((h) => overlaps(around(x, z, 1), h, 3))) return null;
    return { x, y: heightAt(x, z), z, dx: uz * side, dz: -ux * side, district: districtAt(x, 0, z) };
  }).filter((l) => l !== null);
});

// ---------------------------------------------------------------- solid things

const FLAT: Vec3 = [0, 0, 0];

function spec(id: string, kind: BoxSpec['kind'], r: Rect, bottom: number, top: number): BoxSpec {
  return {
    id,
    kind,
    position: [(r.x0 + r.x1) / 2, (bottom + top) / 2, (r.z0 + r.z1) / 2],
    rotation: FLAT,
    size: [r.x1 - r.x0, top - bottom, r.z1 - r.z0],
  };
}

/** Cuts holes out of a rectangle, leaving smaller rectangles. */
function cut(from: readonly Rect[], hole: Rect): Rect[] {
  return from.flatMap((r) => {
    if (!overlaps(r, hole)) return [r];
    const z0 = Math.max(r.z0, hole.z0);
    const z1 = Math.min(r.z1, hole.z1);
    return [
      { ...r, z1: z0 },
      { ...r, z0: z1 },
      { x0: r.x0, x1: hole.x0, z0, z1 },
      { x0: hole.x1, x1: r.x1, z0, z1 },
    ].filter((p) => p.x1 - p.x0 > 0.001 && p.z1 - p.z0 > 0.001);
  });
}

/** Flat ground, with openings for the ramps. The hill fills the gap in its corner. */
export const FLAT_GROUND: readonly Rect[] = [HILL_AREA, ...HOLES].reduce<Rect[]>(cut, [CITY]);

export const PIER_DECK: Rect = { x0: -7, z0: -62, x1: 7, z1: 0 };

/** Floors, walls and ceilings of the tunnels. */
export const TUNNEL_BOXES: readonly BoxSpec[] = (() => {
  const out: BoxSpec[] = [];
  const { depth, halfWidth: w, height } = TUNNEL;
  const floor = -depth;
  const thick = 0.5;
  const c = CHAMBER;
  PORTALS.forEach((p, n) => {
    /** A box along the way down: from `u0` to `u1` metres past the top, and `v0` to `v1` metres to the side. */
    const along = (id: string, kind: BoxSpec['kind'], u0: number, u1: number, v0: number, v1: number, bottom: number, top: number) => {
      const [x, z] = p.top;
      const xs = [x + p.dx * u0 - p.dz * v0, x + p.dx * u1 - p.dz * v1];
      const zs = [z + p.dz * u0 + p.dx * v0, z + p.dz * u1 + p.dx * v1];
      const r = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
      out.push(spec(`tunnel-${n}-${id}`, kind, r, bottom, top));
    };
    const run = Math.hypot(p.foot[0] - p.top[0], p.foot[1] - p.top[1]);
    const end = Math.hypot(c.x - p.top[0], c.z - p.top[1]) - c.half;
    const angle = Math.atan2(depth, run);
    const slope = Math.hypot(depth, run);
    // The ramp hangs below its driving surface by half its thickness, measured square to the slope.
    const drop = 0.3;
    const push = Math.sin(angle) * drop;
    out.push({
      id: `tunnel-${n}-ramp`,
      kind: 'ramp',
      position: [
        (p.top[0] + p.foot[0]) / 2 - p.dx * push,
        -depth / 2 - Math.cos(angle) * drop,
        (p.top[1] + p.foot[1]) / 2 - p.dz * push,
      ],
      rotation: p.dz ? [angle * p.dz, 0, 0] : [0, 0, -angle * p.dx],
      size: p.dz ? [w * 2, drop * 2, slope] : [slope, drop * 2, w * 2],
    });
    for (const side of [-1, 1]) {
      along(`cut-${side}`, 'wall', 0, run, side * w, side * (w + thick), floor - 1, 0.9);
      along(`wall-${side}`, 'wall', run, end - thick, side * w, side * (w + thick), floor - 1, floor + height + 0.5);
    }
    along('header', 'wall', run, run + thick, -w, w, floor + height, 0.9);
    along('floor', 'ground', run - 0.3, end, -w, w, floor - 1, floor);
    along('ceiling', 'wall', run + thick, end - thick, -w, w, floor + height, floor + height + 1);
    // The chamber wall on this side, with an opening.
    along('chamber-left', 'wall', end - thick, end, -c.half, -w, floor - 1, floor + c.height);
    along('chamber-right', 'wall', end - thick, end, w, c.half, floor - 1, floor + c.height);
    along('chamber-lintel', 'wall', end - thick, end, -w, w, floor + height, floor + c.height);
  });
  const room = around(c.x, c.z, c.half);
  out.push(spec('chamber-floor', 'ground', room, floor - 1, floor));
  out.push(spec('chamber-ceiling', 'wall', room, floor + c.height, -1));
  out.push(spec('chamber-south', 'wall', { ...room, z0: room.z1, z1: room.z1 + thick }, floor - 1, floor + c.height));
  for (const x of [-11, 11]) for (const z of [-11, 11]) out.push(spec(`pillar-${x}-${z}`, 'solid', around(c.x + x, c.z + z, 0.9), floor, floor + c.height));
  return out;
})();

/** Where lights hang in the tunnels. */
export const TUNNEL_LIGHTS: readonly Vec3[] = [
  ...PORTALS.flatMap((p) => {
    const length = Math.hypot(CHAMBER.x - p.foot[0], CHAMBER.z - p.foot[1]) - CHAMBER.half;
    return Array.from({ length: Math.floor(length / 16) }, (_, i): Vec3 => [
      p.foot[0] + p.dx * (8 + i * 16), -TUNNEL.depth + TUNNEL.height - 0.25, p.foot[1] + p.dz * (8 + i * 16),
    ]);
  }),
  [CHAMBER.x, -TUNNEL.depth + CHAMBER.height - 0.4, CHAMBER.z],
  // One in each corner, so the walls can be seen.
  ...[-13, 13].flatMap((x) => [-13, 13].map((z): Vec3 => [CHAMBER.x + x, -TUNNEL.depth + CHAMBER.height - 0.4, CHAMBER.z + z])),
];

const EDGE_HEIGHT = 5;
const { x0, x1, z1 } = CITY;
const deck = PIER_DECK;

/** Ground and outer walls. These always exist, so nothing can ever fall while a district is loading. */
export const CITY_BOXES: readonly BoxSpec[] = [
  ...FLAT_GROUND.map((r, i) => spec(`ground-${i}`, 'ground', r, -1, 0)),
  spec('deck', 'ground', deck, -1, 0),
  ...TUNNEL_BOXES,
  spec('edge-west', 'wall', { x0: x0 - 1, x1: x0, z0: -1, z1: z1 + 1 }, -1, EDGE_HEIGHT),
  spec('edge-east', 'wall', { x0: x1, x1: x1 + 1, z0: -1, z1: z1 + 1 }, -1, EDGE_HEIGHT),
  spec('edge-south', 'wall', { x0, x1, z0: z1, z1: z1 + 1 }, -1, EDGE_HEIGHT),
  spec('quay-west', 'barrier', { x0, x1: deck.x0, z0: -0.2, z1: 0.2 }, 0, 3),
  spec('quay-east', 'barrier', { x0: deck.x1, x1, z0: -0.2, z1: 0.2 }, 0, 3),
  spec('pier-west', 'barrier', { x0: deck.x0 - 0.2, x1: deck.x0, z0: deck.z0, z1: 0 }, 0, 3),
  spec('pier-east', 'barrier', { x0: deck.x1, x1: deck.x1 + 0.2, z0: deck.z0, z1: 0 }, 0, 3),
  spec('pier-north', 'barrier', { ...deck, z1: deck.z0 + 0.2 }, 0, 3),
];

const partBox = (id: string, p: Part): BoxSpec => ({
  id, kind: 'solid', position: [p.x, p.y + p.h / 2, p.z], rotation: FLAT, size: [p.w, p.h, p.d],
});

/** Solid things that come and go with their district. */
export const DISTRICT_BOXES: Record<DistrictId, readonly BoxSpec[]> = (() => {
  const out = Object.fromEntries(DISTRICTS.map((d) => [d, [] as BoxSpec[]])) as Record<DistrictId, BoxSpec[]>;
  BUILDINGS.forEach((b, i) => out[b.district].push(partBox(`building-${i}`, b)));
  CONTAINERS.forEach((b, i) => out[b.district].push(partBox(`container-${i}`, b)));
  LANDMARKS.forEach((l) => l.parts.forEach((p, i) => out[l.district].push(partBox(`${l.id}-${i}`, p))));
  LAMPS.forEach((l, i) => out[l.district].push({
    id: `lamp-${i}`, kind: 'solid', position: [l.x, l.y + 3.5, l.z], rotation: FLAT, size: [0.26, 7, 0.26],
  }));
  return out;
})();

/** The ground each district covers, used to decide when to load it. */
export const DISTRICT_AREAS: Record<DistrictId, readonly Rect[]> = {
  harbour: [{ x0, z0: 0, x1: 95, z1: 232 }],
  'old-town': [{ x0, z0: 232, x1: 95, z1: 505 }],
  docklands: [{ x0: 95, z0: 0, x1, z1: 414 }],
  civic: [{ x0: 0, z0: 505, x1, z1 }, { x0: 95, z0: 414, x1, z1: 505 }],
  heights: [{ x0, z0: 505, x1: 0, z1 }],
  tunnels: [
    { x0: 43, z0: 60, x1: 52, z1: 277.5 },
    { x0: -180, z0: 273, x1: 275, z1: 282 },
    around(CHAMBER.x, CHAMBER.z, CHAMBER.half),
  ],
};

/** Metres from a place to the nearest part of a district. 0 inside it. */
export function distanceTo(id: DistrictId, x: number, z: number): number {
  let best = Infinity;
  for (const r of DISTRICT_AREAS[id]) {
    best = Math.min(best, Math.hypot(Math.max(0, r.x0 - x, x - r.x1), Math.max(0, r.z0 - z, z - r.z1)));
  }
  return best;
}
