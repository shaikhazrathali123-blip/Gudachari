import { EDGES, NODES, heightAt } from './city';

export interface RoutePoint {
  x: number;
  y: number;
  z: number;
}

export interface OnRoad extends RoutePoint {
  edge: number;
  /** Metres from the place that was asked about. */
  distance: number;
}

/** Anyone lower than this is on a ramp or in a tunnel. Anyone higher is on the streets. */
const UNDERGROUND = -1;

type Place = { x: number; y?: number; z: number };

const fromTo = (a: RoutePoint, b: RoutePoint) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The nearest point on any road, as seen on the map. `streets` leaves out the tunnels, and so does a place without a height. */
export function nearestRoad(p: Place, streets = false): OnRoad {
  const under = !streets && p.y !== undefined && p.y < UNDERGROUND;
  const best: OnRoad = { x: 0, y: 0, z: 0, edge: -1, distance: Infinity };
  EDGES.forEach((e, i) => {
    if (e.under !== under) return;
    const a = NODES[e.a]!;
    const b = NODES[e.b]!;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
    const [x, z] = [a.x + dx * t, a.z + dz * t];
    const distance = Math.hypot(p.x - x, p.z - z);
    // Streets on the hill follow the ground, not the straight line between crossings.
    if (distance < best.distance) Object.assign(best, { x, y: under ? a.y + (b.y - a.y) * t : heightAt(x, z), z, edge: i, distance });
  });
  return best;
}

const LINKS: readonly (readonly { to: number; length: number; under: boolean }[])[] = (() => {
  const out = NODES.map(() => [] as { to: number; length: number; under: boolean }[]);
  for (const { a, b, length, under } of EDGES) {
    out[a]!.push({ to: b, length, under });
    out[b]!.push({ to: a, length, under });
  }
  return out;
})();

/**
 * The shortest way by road, from the road nearest `from` to the road nearest `to`.
 * It keeps to the streets unless the traveller or the goal is already underground.
 */
export function findRoute(from: Place, to: Place): RoutePoint[] {
  const start = nearestRoad(from);
  const end = nearestRoad(to);
  const point = ({ x, y, z }: RoutePoint): RoutePoint => ({ x, y, z });
  if (start.edge === end.edge) return [point(start), point(end)];

  const first = EDGES[start.edge]!;
  const last = EDGES[end.edge]!;
  const tunnels = first.under || last.under;
  const cost = new Float64Array(NODES.length).fill(Infinity);
  const before = new Int32Array(NODES.length).fill(-1);
  const done = new Uint8Array(NODES.length);
  for (const n of [first.a, first.b]) cost[n] = fromTo(start, NODES[n]!);

  for (;;) {
    let here = -1;
    for (let i = 0; i < cost.length; i++) if (!done[i] && cost[i]! < (here < 0 ? Infinity : cost[here]!)) here = i;
    if (here < 0) break;
    done[here] = 1;
    for (const { to: next, length, under } of LINKS[here]!) {
      if (under && !tunnels) continue;
      if (cost[here]! + length < cost[next]!) {
        cost[next] = cost[here]! + length;
        before[next] = here;
      }
    }
  }
  const total = (n: number) => cost[n]! + fromTo(NODES[n]!, end);
  const middle: RoutePoint[] = [];
  for (let n = total(last.a) <= total(last.b) ? last.a : last.b; n >= 0; n = before[n]!) middle.push(point(NODES[n]!));
  // A route that starts or ends at a crossing should not hold that crossing twice.
  const between = middle.reverse().filter((p) => fromTo(p, start) > 0.01 && fromTo(p, end) > 0.01);
  return [point(start), ...between, point(end)];
}

export function routeLength(points: readonly RoutePoint[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    sum += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y, points[i]!.z - points[i - 1]!.z);
  }
  return sum;
}
