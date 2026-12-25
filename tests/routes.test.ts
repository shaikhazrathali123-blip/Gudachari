import { describe, expect, it } from 'vitest';
import { BUILDINGS, CHAMBER, CITY, EDGES, HOLES, NODES, PORTALS, TUNNEL, heightAt } from '@/game/world/city';
import { type RoutePoint, findRoute, nearestRoad, routeLength } from '@/game/world/routes';
import { seeded } from './harness';

const DEEP = -TUNNEL.depth;
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const far = (a: RoutePoint, b: RoutePoint) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Shortest distances between all nodes, worked out in the plainest way (Floyd-Warshall). */
function table(under: boolean): number[][] {
  const d = NODES.map((_, i) => NODES.map((__, j) => (i === j ? 0 : Infinity)));
  for (const e of EDGES) if (under || !e.under) d[e.a]![e.b] = d[e.b]![e.a] = e.length;
  for (let k = 0; k < d.length; k++) for (const row of d) for (let j = 0; j < d.length; j++) {
    row[j] = Math.min(row[j]!, row[k]! + d[k]![j]!);
  }
  return d;
}
const STREETS = table(false);
const ALL = table(true);

function shortest(a: ReturnType<typeof nearestRoad>, b: ReturnType<typeof nearestRoad>, d: number[][]): number {
  if (a.edge === b.edge) return far(a, b);
  const ends = (i: number) => [EDGES[i]!.a, EDGES[i]!.b];
  return Math.min(...ends(a.edge).flatMap((m) => ends(b.edge).map((n) => far(a, NODES[m]!) + d[m]![n]! + far(NODES[n]!, b))));
}

const anywhere = (random: () => number, room = 0) => ({
  x: CITY.x0 - room + random() * (CITY.x1 - CITY.x0 + 2 * room),
  z: CITY.z0 - room + random() * (CITY.z1 - CITY.z0 + 2 * room),
});
/** A place on a tunnel or ramp, at least two metres down. */
function below(random: () => number): RoutePoint {
  const under = EDGES.filter((e) => e.under);
  const e = under[Math.floor(random() * under.length)]!;
  const [a, b] = [NODES[e.a]!, NODES[e.b]!];
  const t = 0.3 + random() * 0.7;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}
const isUnder = (p: RoutePoint) => p.y < -0.01;

/** Every step of a route must run along a real road. */
function checkJoined(route: readonly RoutePoint[]) {
  expect(route.length).toBeGreaterThan(1);
  for (let i = 1; i < route.length; i++) {
    const [p, q] = [route[i - 1]!, route[i]!];
    const mid = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 };
    const on = EDGES.some((e) => [p, q, mid].every((m) => {
      const [a, b] = [NODES[e.a]!, NODES[e.b]!];
      return flat(a, m) + flat(m, b) - flat(a, b) < 1e-6;
    }));
    expect(on, JSON.stringify([p, q])).toBe(true);
  }
}

describe('the nearest road', () => {
  it('is truly the nearest one on the map', () => {
    const random = seeded(5);
    for (let n = 0; n < 2000; n++) {
      const p = anywhere(random, 60);
      let best = Infinity;
      for (const e of EDGES) {
        if (e.under) continue;
        const [a, b] = [NODES[e.a]!, NODES[e.b]!];
        // Streets run straight along x or z, so the nearest point is found by clamping.
        const x = Math.min(Math.max(a.x, b.x), Math.max(Math.min(a.x, b.x), p.x));
        const z = Math.min(Math.max(a.z, b.z), Math.max(Math.min(a.z, b.z), p.z));
        best = Math.min(best, Math.hypot(p.x - x, p.z - z));
      }
      for (const q of [p, { ...p, y: heightAt(p.x, p.z) }]) {
        const r = nearestRoad(q);
        expect(EDGES[r.edge]!.under).toBe(false);
        expect(flat(r, p)).toBeCloseTo(best, 6);
        expect(r.distance).toBeCloseTo(best, 6);
        expect(r.y).toBeCloseTo(heightAt(r.x, r.z), 6);
      }
    }
  });

  it('is the street and not the tunnel for someone above a tunnel or beside a ramp', () => {
    expect(EDGES[nearestRoad({ x: CHAMBER.x, y: 0, z: CHAMBER.z }).edge]!.under).toBe(false);
    for (const h of HOLES) for (const [x, z] of [[h.x0 - 1.5, h.z0 - 1.5], [h.x1 + 1.5, h.z1 + 1.5]] as const) {
      expect(EDGES[nearestRoad({ x, y: 0.05, z }).edge]!.under, `${x}, ${z}`).toBe(false);
    }
  });

  it('is the tunnel for someone in it', () => {
    const random = seeded(6);
    for (let n = 0; n < 500; n++) {
      const p = below(random);
      const r = nearestRoad({ x: p.x + random() * 3, y: p.y, z: p.z + random() * 3 });
      expect(EDGES[r.edge]!.under).toBe(true);
      expect(far(r, p)).toBeLessThan(5);
    }
  });
});

describe('routes', () => {
  it('are the shortest by street between random places', () => {
    const random = seeded(7);
    for (let n = 0; n < 1500; n++) {
      const [a, b] = [anywhere(random, 40), anywhere(random, 40)];
      const from = n % 2 ? a : { ...a, y: heightAt(a.x, a.z) };
      const route = findRoute(from, b);
      checkJoined(route);
      expect(route.some(isUnder)).toBe(false);
      expect(routeLength(route)).toBeCloseTo(shortest(nearestRoad(from), nearestRoad(b), STREETS), 4);
      expect(flat(route[0]!, a)).toBeCloseTo(nearestRoad(from).distance, 6);
      expect(flat(route.at(-1)!, b)).toBeCloseTo(nearestRoad(b).distance, 6);
    }
  });

  it('are the shortest by any road when the traveller or the goal is underground', () => {
    const random = seeded(8);
    for (let n = 0; n < 1500; n++) {
      const p = below(random);
      const q = n % 3 ? anywhere(random) : below(random);
      for (const [from, to] of [[p, q], [q, p]] as const) {
        const route = findRoute(from, to);
        checkJoined(route);
        expect(routeLength(route)).toBeCloseTo(shortest(nearestRoad(from), nearestRoad(to), ALL), 4);
      }
    }
  });

  it('stay on the streets between two portals', () => {
    for (const a of PORTALS) for (const b of PORTALS) {
      if (a === b) continue;
      const at = (p: typeof a) => ({ x: p.road[0], y: 0, z: p.road[1] });
      expect(findRoute(at(a), at(b)).some(isUnder)).toBe(false);
    }
  });

  it('go straight there when both ends are on one road', () => {
    const route = findRoute({ x: 2, y: 0, z: 60 }, { x: -3, y: 0, z: 120 });
    expect(route).toEqual([{ x: 0, y: 0, z: 60 }, { x: 0, y: 0, z: 120 }]);
    const tunnel = findRoute({ x: 100, y: DEEP, z: 278 }, { x: 180, y: DEEP, z: 277 });
    expect(tunnel).toHaveLength(2);
    expect(far(tunnel[0]!, { x: 100, y: DEEP, z: 277.5 })).toBeLessThan(1e-6);
    expect(far(tunnel[1]!, { x: 180, y: DEEP, z: 277.5 })).toBeLessThan(1e-6);
  });

  it('work from inside buildings', () => {
    for (const b of BUILDINGS) {
      const route = findRoute({ x: b.x, y: heightAt(b.x, b.z), z: b.z }, { x: 0, y: 0, z: 90 });
      checkJoined(route);
      expect(flat(route[0]!, b)).toBeLessThan(100);
    }
  });

  it('work from outside the city, starting at its nearest road', () => {
    for (const [x, z] of [[-900, 300], [900, 700], [0, -62], [100, 2000], [-900, -900]] as const) {
      const route = findRoute({ x, y: 0, z }, { x: 190, y: 0, z: 400 });
      checkJoined(route);
      expect(flat(route[0]!, { x, z })).toBeCloseTo(nearestRoad({ x, z }).distance, 6);
    }
  });

  it('never repeat a point, even when they start or end at a crossing', () => {
    for (const a of NODES) for (const b of NODES) {
      if (a === b) continue;
      const route = findRoute(a, b);
      for (let i = 1; i < route.length; i++) expect(far(route[i - 1]!, route[i]!)).toBeGreaterThan(0.01);
      expect(far(route[0]!, a)).toBeLessThan(1e-6);
      expect(far(route.at(-1)!, b)).toBeLessThan(1e-6);
    }
  });

  it('take under two milliseconds each', () => {
    const random = seeded(9);
    const pairs = Array.from({ length: 1000 }, () => [anywhere(random), anywhere(random)] as const);
    const start = performance.now();
    for (const [a, b] of pairs) findRoute(a, b);
    const each = (performance.now() - start) / pairs.length;
    console.log(`findRoute: ${each.toFixed(3)} ms each`);
    expect(each).toBeLessThan(2);
  });
});
