import { EDGES, NODES } from './city';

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

/** Routes keep to the streets unless the traveller or the goal is already underground. */
const TUNNEL_COST = 6;

/** The nearest point on any road. `streets` leaves out the tunnels. */
export function nearestRoad(p: { x: number; y?: number; z: number }, streets = false): OnRoad {
  const best: OnRoad = { x: 0, y: 0, z: 0, edge: -1, distance: Infinity };
  EDGES.forEach((e, i) => {
    if (streets && e.under) return;
    const a = NODES[e.a]!;
    const b = NODES[e.b]!;
    const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
    // Without a height, tunnels are never the nearest road.
    const py = p.y ?? a.y;
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (py - a.y) * dy + (p.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz)));
    const [x, y, z] = [a.x + dx * t, a.y + dy * t, a.z + dz * t];
    // Height counts for more, so a street above a tunnel is not mistaken for it.
    const distance = Math.hypot(p.x - x, (p.y === undefined ? 0 : p.y - y) * 4, p.z - z);
    if (distance < best.distance) Object.assign(best, { x, y, z, edge: i, distance });
  });
  return best;
}

const LINKS: readonly (readonly { to: number; cost: number }[])[] = (() => {
  const out = NODES.map(() => [] as { to: number; cost: number }[]);
  for (const e of EDGES) {
    const cost = e.length * (e.under ? TUNNEL_COST : 1);
    out[e.a]!.push({ to: e.b, cost });
    out[e.b]!.push({ to: e.a, cost });
  }
  return out;
})();

/** The shortest way by road, from the road nearest `from` to the road nearest `to`. */
export function findRoute(from: { x: number; y?: number; z: number }, to: { x: number; y?: number; z: number }): RoutePoint[] {
  const start = nearestRoad(from, from.y === undefined);
  const end = nearestRoad(to, to.y === undefined);
  const point = ({ x, y, z }: RoutePoint): RoutePoint => ({ x, y, z });
  if (start.edge === end.edge) return [point(start), point(end)];

  const reach = (p: RoutePoint, edge: number, node: number) => {
    const n = NODES[node]!;
    return Math.hypot(p.x - n.x, p.y - n.y, p.z - n.z) * (EDGES[edge]!.under ? TUNNEL_COST : 1);
  };
  const cost = new Float64Array(NODES.length).fill(Infinity);
  const before = new Int32Array(NODES.length).fill(-1);
  const done = new Uint8Array(NODES.length);
  const first = EDGES[start.edge]!;
  const last = EDGES[end.edge]!;
  for (const n of [first.a, first.b]) cost[n] = reach(start, start.edge, n);

  for (;;) {
    let here = -1;
    for (let i = 0; i < cost.length; i++) if (!done[i] && cost[i]! < (here < 0 ? Infinity : cost[here]!)) here = i;
    if (here < 0) break;
    done[here] = 1;
    for (const { to: next, cost: c } of LINKS[here]!) {
      if (cost[here]! + c < cost[next]!) {
        cost[next] = cost[here]! + c;
        before[next] = here;
      }
    }
  }
  const total = (n: number) => cost[n]! + reach(end, end.edge, n);
  const middle: RoutePoint[] = [];
  for (let n = total(last.a) <= total(last.b) ? last.a : last.b; n >= 0; n = before[n]!) middle.push(point(NODES[n]!));
  return [point(start), ...middle.reverse(), point(end)];
}

export function routeLength(points: readonly RoutePoint[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) {
    sum += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y, points[i]!.z - points[i - 1]!.z);
  }
  return sum;
}
