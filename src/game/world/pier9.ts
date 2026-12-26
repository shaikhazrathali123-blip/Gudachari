import type { BoxSpec, Vec3 } from './testArea';

/**
 * Pier 9 as plain data: a short road from the south, the harbour yard, and the pier running north over the water.
 * Physics, drawing and tests all read this file. North is -Z, and all ground is at height 0.
 */

export const WATER_LEVEL = -2.2;
export const YARD = { halfWidth: 32, south: 36 } as const;
export const PIER = { halfWidth: 7, north: -62 } as const;
export const ROAD = { halfWidth: 4.5, wall: 6.5 } as const;

const ROAD_POINTS: readonly (readonly [number, number])[] = [
  [-70, 238], [-68, 195], [-46, 152], [-12, 122], [5, 90], [0, 56], [0, YARD.south - 2],
];

export interface RoadPoint {
  x: number;
  z: number;
  /** Direction of travel towards the pier. Same meaning as the player's yaw. */
  yaw: number;
  /** Metres from the start. */
  along: number;
}

/** The middle of the road, one point about every two metres. */
export const ROAD_LINE: readonly RoadPoint[] = (() => {
  const raw: [number, number][] = [];
  const at = (i: number) => ROAD_POINTS[Math.min(ROAD_POINTS.length - 1, Math.max(0, i))]!;
  for (let i = 0; i < ROAD_POINTS.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 20; k++) {
      const t = k / 20;
      const curve = (j: 0 | 1) =>
        0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      raw.push([curve(0), curve(1)]);
    }
  }
  raw.push([...at(ROAD_POINTS.length - 1)]);
  let along = 0;
  return raw.map(([x, z], i) => {
    const from = raw[Math.max(0, i - 1)]!;
    const to = raw[Math.min(raw.length - 1, i + 1)]!;
    if (i > 0) along += Math.hypot(x - from[0], z - from[1]);
    return { x, z, yaw: Math.atan2(from[0] - to[0], from[1] - to[1]), along };
  });
})();

export const ROAD_LENGTH = ROAD_LINE.at(-1)!.along;

/** A place beside the road. Positive `side` is to the right when driving towards the pier. */
export function beside(p: RoadPoint, side: number): [number, number] {
  return [p.x + Math.cos(p.yaw) * side, p.z - Math.sin(p.yaw) * side];
}

export function roadAt(along: number): RoadPoint {
  return ROAD_LINE.find((p) => p.along >= along) ?? ROAD_LINE.at(-1)!;
}

export interface Placed {
  x: number;
  z: number;
  yaw: number;
}

/** Distance to the nearest part of the road or yard, so scenery is never put where the player drives. */
function clearance(x: number, z: number): number {
  const road = Math.min(...ROAD_LINE.map((p) => Math.hypot(p.x - x, p.z - z))) - ROAD.wall;
  const yard = Math.hypot(Math.max(0, Math.abs(x) - YARD.halfWidth), Math.max(0, z - YARD.south, -z));
  return Math.min(road, yard);
}

/** Low concrete walls with fencing along both sides of the road. */
export const WALLS: readonly (Placed & { length: number })[] = [-1, 1].flatMap((side) => {
  const out: (Placed & { length: number })[] = [];
  for (let i = 0; i + 2 < ROAD_LINE.length; i += 2) {
    const [ax, az] = beside(ROAD_LINE[i]!, side * ROAD.wall);
    const [bx, bz] = beside(ROAD_LINE[i + 2]!, side * ROAD.wall);
    const length = Math.hypot(bx - ax, bz - az);
    // On the inside of a bend a piece can shrink to nothing.
    if (length > 0.3) out.push({ x: (ax + bx) / 2, z: (az + bz) / 2, yaw: Math.atan2(ax - bx, az - bz), length: length + 0.25 });
  }
  return out;
}).concat(
  { x: -(YARD.halfWidth + ROAD.wall) / 2, z: YARD.south, yaw: Math.PI / 2, length: YARD.halfWidth - ROAD.wall + 0.5 },
  { x: (YARD.halfWidth + ROAD.wall) / 2, z: YARD.south, yaw: Math.PI / 2, length: YARD.halfWidth - ROAD.wall + 0.5 },
  { x: -YARD.halfWidth, z: YARD.south / 2, yaw: 0, length: YARD.south },
  { x: YARD.halfWidth, z: YARD.south / 2, yaw: 0, length: YARD.south },
  { ...ROAD_LINE[1]!, length: 0 },
).filter((w) => w.length > 0);

/** Yaw 0 puts the lamp's arm over the ground to its north. */
export const LAMPS: readonly Placed[] = [
  ...Array.from({ length: 8 }, (_, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const p = roadAt(14 + i * 27);
    const [x, z] = beside(p, side * 5.9);
    return { x, z, yaw: p.yaw + (side * Math.PI) / 2 };
  }),
  { x: -20, z: 34.5, yaw: 0 },
  { x: 20, z: 34.5, yaw: 0 },
  { x: -22, z: 1.2, yaw: Math.PI },
  { x: 23, z: 1.2, yaw: Math.PI },
  { x: -6.5, z: -14, yaw: -Math.PI / 2 },
  { x: 6.5, z: -48, yaw: Math.PI / 2 },
];

export const WAREHOUSES: readonly Placed[] = (() => {
  const out: Placed[] = [{ x: -46, z: 24, yaw: -Math.PI / 2 }, { x: 46, z: 20, yaw: Math.PI / 2 }];
  for (let along = 12; along < ROAD_LENGTH - 16; along += 4) {
    for (const side of [-1, 1]) {
      const p = roadAt(along);
      const [x, z] = beside(p, side * 17);
      const corners = [-10, 0, 10].flatMap((s) =>
        [-6.5, 6.5].map((d) => {
          const [cx, cz] = beside(p, side * (17 + d));
          return clearance(cx - Math.sin(p.yaw) * s, cz - Math.cos(p.yaw) * s);
        }),
      );
      const apart = out.every((o) => Math.hypot(o.x - x, o.z - z) > 30);
      if (Math.min(...corners) > 1.5 && z > 48 && apart) out.push({ x, z, yaw: p.yaw + (side * Math.PI) / 2 });
    }
  }
  return out;
})();

export const CONTAINER = { width: 2.44, height: 2.59, length: 6.06 } as const;
export const CONTAINER_COLOURS = ['#6d2f22', '#23455c', '#6a6a35', '#35503f', '#77787a', '#7a4a1e'] as const;

interface ContainerSpec extends Placed {
  level: number;
  colour: string;
  /** False for scenery behind the walls, which nobody can touch. */
  solid: boolean;
}

export const CONTAINERS: readonly ContainerSpec[] = (() => {
  const out: ContainerSpec[] = [];
  let n = 0;
  const stack = (x: number, z: number, yaw: number, height: number, solid: boolean) => {
    for (let level = 0; level < height; level++) {
      out.push({ x, z, yaw: yaw + (level % 2 ? 0.015 : 0), level, solid, colour: CONTAINER_COLOURS[(n++ * 5 + level) % 6]! });
    }
  };
  stack(-28, 27, 0, 2, true);
  stack(-25, 27.4, 0.03, 1, true);
  stack(-29, 17, 0.02, 1, true);
  stack(28.4, 28, 0, 2, true);
  stack(25.4, 28.3, -0.04, 2, true);
  for (let i = 0; i < 34; i++) {
    const p = roadAt(4 + Math.floor(i / 2) * 13);
    const side = i % 2 === 0 ? -1 : 1;
    for (const extra of [0, 3]) {
      const [x, z] = beside(p, side * (11 + extra));
      const free = WAREHOUSES.every((w) => Math.hypot(w.x - x, w.z - z) > 14.5);
      const apart = out.every((c) => Math.hypot(c.x - x, c.z - z) > (extra ? 2.9 : 6.5));
      if (free && apart && clearance(x, z) > 3.4 && z > 42) stack(x, z, p.yaw, 1 + ((i * 7 + extra) % 3), false);
    }
  }
  return out;
})();

export const CRANES: readonly Placed[] = [
  { x: -58, z: 6, yaw: 0.05 },
  { x: 62, z: 6, yaw: -0.04 },
];

export const POLICE_CARS: readonly Placed[] = [
  { x: -8, z: 9, yaw: 0.75 },
  { x: 9.5, z: 12, yaw: -1.05 },
];
export const CAR_SIZE = { width: 1.82, height: 1.44, length: 4.54 } as const;

export const HUT: Placed = { x: 17, z: 3.4, yaw: Math.PI };
export const BOAT: Placed = { x: -15, z: -2.4, yaw: Math.PI / 2 };
export const BOLLARDS: readonly Placed[] = [
  ...[-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4].map((x) => ({ x, z: -0.8, yaw: 0 })),
  ...[-28, -20, -10, 10.5, 24, 30].map((x) => ({ x, z: 0.8, yaw: 0 })),
];

/** Things left about the pier. All stand against a rail or wall, away from people and clues. */
export const FISH_BOXES: readonly (Placed & { high: number })[] = [
  { x: -17.6, z: 1.05, yaw: 0.05, high: 5 },
  { x: -18.55, z: 1.1, yaw: -0.08, high: 3 },
  { x: 6.3, z: -9.4, yaw: Math.PI / 2, high: 4 },
];
export const LOBSTER_POTS: readonly (Placed & { y: number })[] = [
  { x: -16.6, y: 0, z: 0.95, yaw: Math.PI / 2 },
  { x: -15.8, y: 0, z: 0.98, yaw: Math.PI / 2 },
  { x: -16.2, y: 0.25, z: 0.96, yaw: Math.PI / 2 },
];
export const CRATES: readonly (Placed & { y: number; size: number })[] = [
  { x: -6.2, y: 0, z: -22, yaw: 0.06, size: 0.8 },
  { x: -6.24, y: 0, z: -22.95, yaw: -0.05, size: 0.8 },
  { x: -6.2, y: 0.81, z: -22.3, yaw: 0.3, size: 0.6 },
];
export const BENCH: Placed = { x: -6.35, z: -7.5, yaw: 0 };
export const BIN: Placed = { x: -6.4, z: -9.1, yaw: 0 };
export const GENERATOR: Placed = { x: -6, z: -55.8, yaw: 0 };

/** The scene of the search. */
export const BODY: Placed = { x: 0.2, z: -61.15, yaw: 0 };
/** Holds the tide gauge. The nine lines are on its south side, and the winch beside it lifts the gauge's float. */
export const GAUGE_HOUSE: Placed = { x: 2.2, z: -59.85, yaw: 0 };
export const WINCH: Placed = { x: 3.7, z: -61.3, yaw: 0 };
/** The rail closes the north side. */
export const TAPE = { west: -5.4, east: 5.4, north: -61.7, south: -53, gap: [-1.2, 1.2] } as const;
export const WORK_LIGHT: Placed = { x: -4.1, z: -56.6, yaw: 0 };
export const FLOOD_AIM: Vec3 = [0.9, 0.7, -60.6];

/** White boards that show the height of the water. The first is on the quay, and the others are beside the road. */
export const TIDE_STAFFS: readonly (Placed & { low: number; high: number })[] = [
  { x: 14.4, z: -0.12, yaw: 0, low: WATER_LEVEL - 0.4, high: 1.9 },
  ...[38, 54].map((back) => {
    const p = roadAt(ROAD_LENGTH - back);
    const [x, z] = beside(p, ROAD.wall - 0.3);
    return { x, z, yaw: p.yaw, low: 0, high: 2.3 };
  }),
];

function solid(id: string, p: Placed, size: Vec3, kind: BoxSpec['kind'] = 'solid', bottom = 0): BoxSpec {
  return { id, kind, position: [p.x, bottom + size[1] / 2, p.z], rotation: [0, p.yaw, 0], size };
}

const EDGE = 3;
const pierLength = -PIER.north;
const start = ROAD_LINE[2]!;

export const PIER_BOXES: readonly BoxSpec[] = [
  { id: 'land', kind: 'ground', position: [-20, -1, 130], rotation: [0, 0, 0], size: [240, 2, 260] },
  { id: 'deck', kind: 'ground', position: [0, -1, -pierLength / 2], rotation: [0, 0, 0], size: [PIER.halfWidth * 2, 2, pierLength] },

  ...WALLS.map((w, i) => solid(`wall-${i}`, w, [0.35, 4, w.length], 'barrier')),
  solid('road-end', start, [ROAD.wall * 2, 4, 0.5], 'barrier'),

  // Railings: nobody can fall or drive into the water.
  solid('quay-west', { x: -(YARD.halfWidth + PIER.halfWidth) / 2, z: 0, yaw: 0 }, [YARD.halfWidth - PIER.halfWidth, EDGE, 0.4], 'barrier'),
  solid('quay-east', { x: (YARD.halfWidth + PIER.halfWidth) / 2, z: 0, yaw: 0 }, [YARD.halfWidth - PIER.halfWidth, EDGE, 0.4], 'barrier'),
  solid('pier-west', { x: -PIER.halfWidth, z: -pierLength / 2, yaw: 0 }, [0.3, EDGE, pierLength], 'barrier'),
  solid('pier-east', { x: PIER.halfWidth, z: -pierLength / 2, yaw: 0 }, [0.3, EDGE, pierLength], 'barrier'),
  solid('pier-north', { x: 0, z: PIER.north, yaw: 0 }, [PIER.halfWidth * 2, EDGE, 0.3], 'barrier'),

  ...BOLLARDS.map((b, i) => solid(`bollard-${i}`, b, [0.36, 1, 0.36])),
  ...LAMPS.map((l, i) => solid(`lamp-${i}`, l, [0.26, 7, 0.26])),
  ...CONTAINERS.filter((c) => c.solid).map((c, i) =>
    solid(`container-${i}`, c, [CONTAINER.width, CONTAINER.height, CONTAINER.length], 'solid', c.level * CONTAINER.height),
  ),
  ...POLICE_CARS.map((c, i) => solid(`police-${i}`, c, [CAR_SIZE.width, CAR_SIZE.height, CAR_SIZE.length])),
  solid('hut', HUT, [2.6, 2.6, 2.2]),
  ...FISH_BOXES.map((b, i) => solid(`fish-boxes-${i}`, b, [0.8, b.high * 0.24, 0.5])),
  solid('lobster-pots', { x: -16.2, z: 0.96, yaw: 0 }, [1.5, 0.5, 0.5]),
  solid('crates', { x: -6.22, z: -22.48, yaw: 0 }, [0.85, 1.4, 1.8]),
  solid('bench', BENCH, [0.6, 0.8, 1.7]),
  solid('bin', BIN, [0.44, 0.8, 0.44]),
  solid('generator', GENERATOR, [0.5, 0.6, 0.7]),
  // Low, so that Rhea can reach over him.
  solid('body', BODY, [0.5, 0.8, 0.9]),
  solid('gauge-house', GAUGE_HOUSE, [1.5, 2.1, 0.6]),
  solid('winch', WINCH, [0.45, 1.1, 0.4]),
  solid('work-light', WORK_LIGHT, [0.5, 1.9, 0.5]),
];
