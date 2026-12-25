import { describe, expect, it } from 'vitest';
import { turned } from '@/game/vehicles/carSim';
import { CHAMBER, DISTRICTS, HILL, PORTALS, TUNNEL, districtAt, heightAt } from '@/game/world/city';
import { type RoutePoint, findRoute, routeLength } from '@/game/world/routes';
import { createCar } from './harness';

// One world for the whole file. The tests put the car where they need it.
const g = createCar('city', 'saloon');

const lean = () => {
  const q = g.body.rotation();
  return 1 - 2 * (q.x * q.x + q.z * q.z);
};
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Drives the real car along a route, slowing for corners, and checks it every step. */
function follow(route: readonly RoutePoint[], cruise = 15) {
  const [first, second] = [route[0]!, route[1]!];
  const yaw = Math.atan2(first.x - second.x, first.z - second.z);
  if (g.car.speed < 1) g.car.place(first.x, first.y + 0.1, first.z, turned(yaw));

  // The route as points one metre apart.
  const line: RoutePoint[] = [];
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1]!, route[i]!];
    const n = Math.max(1, Math.round(Math.hypot(a.x - b.x, a.z - b.z)));
    for (let k = 0; k < n; k++) line.push({ x: a.x + ((b.x - a.x) * k) / n, y: 0, z: a.z + ((b.z - a.z) * k) / n });
  }
  line.push(route.at(-1)!);
  const heading = (i: number) => {
    const [a, b] = [line[Math.max(0, Math.min(i, line.length - 2))]!, line[Math.min(i + 1, line.length - 1)]!];
    return Math.atan2(a.x - b.x, a.z - b.z);
  };

  // A car cannot turn round on the spot, so a route like that is a mistake in the test.
  for (let i = 1; i < line.length - 1; i++) expect(Math.abs(angle(heading(i) - heading(i - 1)))).toBeLessThan(2);

  const seen = new Set<string>();
  const log = { time: 0, arrived: false, widest: 0, lowest: 1, bump: 0, top: -Infinity, bottom: Infinity, slowest: Infinity, seen };
  let near = 0;
  let stuck = 0;
  let rise = 0;
  const limit = (routeLength(route) / 4 + 20) * 60;
  for (let step = 0; step < limit && !log.arrived; step++) {
    const p = g.body.translation();
    while (near < line.length - 1 && Math.hypot(line[near + 1]!.x - p.x, line[near + 1]!.z - p.z) <= Math.hypot(line[near]!.x - p.x, line[near]!.z - p.z) + 0.05) near++;
    const aim = line[Math.min(line.length - 1, near + 4 + Math.round(g.car.speed * 0.25))]!;
    const turn = angle(Math.atan2(p.x - aim.x, p.z - aim.z) - g.car.yaw);
    // Brake in time for the next bend and for the end.
    let wanted = cruise;
    for (let k = 0; k < 40; k++) {
      const bend = Math.abs(angle(heading(near + k + 1) - heading(near + k)));
      if (bend > 0.3) wanted = Math.min(wanted, Math.sqrt(5 ** 2 + 2 * 4 * Math.max(0, k - 5)));
    }
    const speed = g.car.speed;
    const throttle = speed < wanted ? 1 : speed > wanted + 1.5 ? -0.6 : 0;
    g.drive(1 / 60, { throttle, steer: Math.max(-1, Math.min(1, -turn * 3)), handbrake: false });

    const q = g.body.translation();
    const where = `at ${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)}`;
    const v = g.body.linvel().y;
    if (step > 60) log.bump = Math.max(log.bump, Math.abs(v - rise));
    rise = v;
    log.widest = Math.max(log.widest, Math.hypot(line[near]!.x - q.x, line[near]!.z - q.z));
    log.lowest = Math.min(log.lowest, lean());
    log.top = Math.max(log.top, q.y);
    log.bottom = Math.min(log.bottom, q.y);
    seen.add(districtAt(q.x, q.y, q.z));
    if (q.y < -TUNNEL.depth - 0.6 || (q.y > -1 && q.y < heightAt(q.x, q.z) - 1.2)) throw new Error(`fell through ${where}`);
    stuck = Math.abs(g.car.speed) < 0.5 ? stuck + 1 : 0;
    if (stuck > 180) throw new Error(`stuck ${where}`);
    log.time = step / 60;
    log.arrived = near >= line.length - 3;
  }
  return log;
}

/** Joins the routes between places into one. */
const via = (...stops: { x: number; y: number; z: number }[]) =>
  stops.slice(1).flatMap((to, i) => findRoute(stops[i]!, to).slice(i ? 1 : 0));
const report = (name: string, r: readonly RoutePoint[], log: ReturnType<typeof follow>) =>
  console.log(`${name}: ${routeLength(r).toFixed(0)} m in ${log.time.toFixed(0)} s, off line ${log.widest.toFixed(1)} m, upright ${log.lowest.toFixed(2)}, bump ${log.bump.toFixed(2)} m/s, heights ${log.bottom.toFixed(1)} to ${log.top.toFixed(1)}`);

describe('driving across the city', () => {
  it('follows routes through all five districts and over the hill', () => {
    const route = via(
      { x: 0, y: 0, z: 90 }, { x: -380, y: 0, z: 100 }, { x: -190, y: 0, z: 380 }, { x: -95, y: heightAt(-95, 550), z: 550 }, { x: -190, y: heightAt(-190, 660), z: 660 },
      { x: -285, y: heightAt(-285, 640), z: 640 }, { x: -380, y: 0, z: 740 },
      { x: 95, y: 0, z: 740 }, { x: 380, y: 0, z: 600 }, { x: 380, y: 0, z: 80 }, { x: 95, y: 0, z: 80 },
    );
    g.car.speed = 0;
    const log = follow(route);
    report('lap', route, log);
    expect(log.arrived).toBe(true);
    expect([...log.seen].sort()).toEqual(DISTRICTS.filter((d) => d !== 'tunnels').sort());
    expect(log.top).toBeGreaterThan(8);
    expect(log.widest).toBeLessThan(5);
    expect(log.lowest).toBeGreaterThan(0.9);
  });

  it('climbs straight over the hill from four sides, on road and grass', () => {
    for (const [a, b] of [
      [{ x: -190, z: 505 }, { x: -190, z: 778 }], [{ x: -285, z: 778 }, { x: -285, z: 505 }],
      [{ x: -380, z: 596 }, { x: -95, z: 596 }], [{ x: -95, z: 687 }, { x: -380, z: 687 }],
    ] as const) {
      const route = [a, b].map((p) => ({ ...p, y: heightAt(p.x, p.z) }));
      g.car.speed = 0;
      const log = follow(route);
      report(`hill ${a.x}, ${a.z}`, route, log);
      expect(log.arrived).toBe(true);
      expect(log.top).toBeGreaterThan(heightAt(HILL.x + 47.5, HILL.z) - 1.5);
      expect(log.lowest).toBeGreaterThan(0.9);
    }
  });
});

describe('driving through the tunnels', () => {
  const centre = { x: CHAMBER.x, y: -TUNNEL.depth, z: CHAMBER.z };
  it.each(PORTALS.map((_, i) => i))('goes in by portal %i, through the chamber and out by the next', (i) => {
    const [a, b] = [PORTALS[i]!, PORTALS[(i + 1) % PORTALS.length]!];
    const at = (p: typeof a) => ({ x: p.road[0], y: 0, z: p.road[1] });
    const route = via(at(a), centre, at(b));
    g.car.speed = 0;
    const log = follow(route, 13);
    report(`portal ${i}`, route, log);
    expect(log.arrived).toBe(true);
    expect(log.bottom).toBeLessThan(-7.5);
    expect(log.bottom).toBeGreaterThan(-8.5);
    expect(log.lowest).toBeGreaterThan(0.9);
    // A smooth change of slope, not a kerb: no sudden jolt between two steps.
    expect(log.bump).toBeLessThan(1);
  });
});
