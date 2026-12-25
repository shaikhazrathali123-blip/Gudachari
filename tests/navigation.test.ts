import { describe, expect, it } from 'vitest';
import { ARRIVE, OFF_ROUTE, REPLAN_MS, createNavigation, follow } from '@/game/core/navigation';
import { drawCity } from '@/game/ui/mapDraw';
import { LABELS, LABEL_HEIGHT, MAP_AREA, clampView, fitScale, onLand, onMinimap, panBy, placeLabels, toScreen, toWorld, wholeCity, zoomAt } from '@/game/ui/mapView';
import { BUILDINGS, LANDMARKS, NODES, TUNNEL, heightAt } from '@/game/world/city';
import { findRoute, nearestRoad, type RoutePoint, routeLength } from '@/game/world/routes';

const street = (x: number, z: number): RoutePoint => ({ x, y: heightAt(x, z), z });

/** Moves along a route in steps, as a careful driver would. */
function* drive(route: readonly RoutePoint[], step: number): Generator<RoutePoint> {
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1]!, route[i]!];
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step);
    for (let k = 1; k <= n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n;
      const z = a.z + ((b.z - a.z) * k) / n;
      const y = a.y + ((b.y - a.y) * k) / n;
      // On the hill the ground is not on the straight line between crossings.
      yield { x, y: y < -0.01 ? y : heightAt(x, z), z };
    }
  }
}

describe('following a route', () => {
  it('trims what has been passed, keeps one route while on it, and arrives at every landmark', () => {
    for (const l of LANDMARKS) {
      const nav = createNavigation();
      const marker = { x: l.x, z: l.z };
      const start = street(2.5, 88);
      let now = 1000;
      follow(nav, marker, start, now);
      const planned = nav.plannedAt;
      let left = nav.left;
      let arrived = false;
      for (const p of drive(findRoute(start, marker), 2)) {
        now += 50;
        arrived = follow(nav, marker, p, now);
        expect(nav.left).toBeLessThanOrEqual(left + 0.001);
        left = nav.left;
        if (arrived) break;
        expect(Math.hypot(nav.points[0]!.x - p.x, nav.points[0]!.z - p.z)).toBeLessThan(0.01);
      }
      expect(nav.plannedAt).toBe(planned);
      expect(arrived).toBe(true);
      expect(nav.arrived).toBe(true);
      expect(left).toBeLessThanOrEqual(ARRIVE + 0.001);
      follow(nav, null, start, now + 50);
      expect([nav.marker, nav.points.length, nav.left]).toEqual([null, 0, 0]);
    }
  });

  it('finds a new route off the old one, but only a few times a second', () => {
    const nav = createNavigation();
    const marker = { x: 285, z: 600 };
    follow(nav, marker, street(0, 88), 0);
    const first = nav.points;
    // A little way off, on the pavement, is still the same route.
    follow(nav, marker, { x: 7, y: 0, z: 95 }, 1000);
    expect(nav.points).toBe(first);
    // The wrong way down a side road.
    const wrong = street(-190, 141);
    follow(nav, marker, wrong, 1000 + REPLAN_MS);
    const second = nav.points;
    expect(second).not.toBe(first);
    expect(Math.hypot(second[0]!.x - wrong.x, second[0]!.z - wrong.z)).toBeLessThan(1);
    follow(nav, marker, street(-285, 232), 1000 + REPLAN_MS * 1.5);
    expect(nav.points).toBe(second);
    follow(nav, marker, street(-285, 232), 1000 + REPLAN_MS * 2);
    expect(nav.points).not.toBe(second);
  });

  it('does not keep working on a route for someone standing far from any road', () => {
    const nav = createNavigation();
    const marker = { x: 285, z: 600 };
    const yard = { x: 47.5, y: 0, z: 186.5 };
    follow(nav, marker, yard, 0);
    const { points } = nav;
    expect(nearestRoad(yard, true).distance).toBeGreaterThan(OFF_ROUTE);
    for (let now = 0; now < 5000; now += 33) follow(nav, marker, yard, now);
    expect(nav.points).toBe(points);
  });

  it('leads to the road nearest a marker inside a building, and arrives there', () => {
    const b = BUILDINGS.find((v) => nearestRoad(v, true).distance > ARRIVE + 5)!;
    const nav = createNavigation();
    const marker = { x: b.x, z: b.z };
    follow(nav, marker, street(2.5, 88), 0);
    const end = nav.points.at(-1)!;
    const road = nearestRoad(marker, true);
    expect([end.x, end.y, end.z]).toEqual([road.x, road.y, road.z]);
    follow(nav, marker, street(end.x, end.z), 1000);
    expect(nav.arrived).toBe(true);
  });

  it('tells a tunnel from the street above it', () => {
    const under = { x: -47.5, y: -TUNNEL.depth, z: 277.5 };
    const nav = createNavigation();
    const marker = { x: -47.5, z: 280 };
    follow(nav, marker, under, 0);
    expect(nav.points[0]!.y).toBeLessThan(-4);
    // Right below the marker, but not there.
    expect(follow(nav, marker, under, 1000)).toBe(false);
    expect(follow(nav, marker, { ...under, y: 0 }, 2000)).toBe(true);

    // Going from the street to the tunnel at the same spot asks for a new route.
    const far = { x: 285, z: 600 };
    const over = street(95, 277.5);
    follow(nav, far, over, 3000);
    const above = nav.points;
    expect(above.every((p) => p.y > -1)).toBe(true);
    follow(nav, far, { ...over, y: -TUNNEL.depth }, 4000);
    expect(nav.points).not.toBe(above);
    expect(nav.points[0]!.y).toBeLessThan(-4);
  });

  it('copes with a loaded save: a marker from the save, with the player one frame behind', () => {
    const nav = createNavigation();
    const old = street(0, 141);
    const marker = { x: 0, z: 145 };
    const loaded = street(285, 505);
    expect(follow(nav, marker, old, 5000)).toBe(false);
    expect(follow(nav, marker, old, 5033)).toBe(false);
    expect(follow(nav, marker, loaded, 5066)).toBe(false);
    follow(nav, marker, loaded, 5000 + REPLAN_MS);
    expect(nearestRoad(loaded).distance).toBeLessThan(1);
    expect(nav.points[0]!.x).toBeCloseTo(285, 1);
    expect(nav.left).toBeCloseTo(routeLength(findRoute(loaded, marker)), 3);
    // A save without a marker stops it.
    follow(nav, null, loaded, 6000);
    expect(nav.points).toEqual([]);
    expect(nav.arrived).toBe(false);
  });
});

describe('the map', () => {
  const sizes = [{ w: 351, h: 470 }, { w: 520, h: 351 }, { w: 1000, h: 650 }];

  it('turns places into pixels and back', () => {
    for (const s of sizes) {
      for (const v of [wholeCity(s), { x: 120, z: 300, scale: 2.5 }]) {
        for (const n of NODES) {
          const p = toScreen(v, s, n.x, n.z);
          const w = toWorld(v, s, p.x, p.y);
          expect(w.x).toBeCloseTo(n.x, 6);
          expect(w.z).toBeCloseTo(n.z, 6);
        }
      }
      // North is up, east is right.
      const v = wholeCity(s);
      expect(toScreen(v, s, 0, 0).y).toBeLessThan(toScreen(v, s, 0, 100).y);
      expect(toScreen(v, s, 0, 0).x).toBeLessThan(toScreen(v, s, 100, 0).x);
    }
  });

  it('keeps the city in view however far it is moved or zoomed', () => {
    for (const s of sizes) {
      expect(clampView({ x: 0, z: 0, scale: 0.001 }, s).scale).toBe(fitScale(s));
      let v = wholeCity(s);
      for (const [dx, dy, factor] of [[9999, 0, 3], [0, -9999, 50], [-9999, 9999, 0.4], [77, -9999, 0.001]] as const) {
        v = panBy(zoomAt(v, s, 10, 10, factor), s, dx, dy);
        const a = toWorld(v, s, 0, 0);
        const b = toWorld(v, s, s.w, s.h);
        // Either the edge of the map is not passed, or the whole map is inside the screen.
        expect(a.x >= MAP_AREA.x0 - 1e-6 || b.x >= MAP_AREA.x1).toBe(true);
        expect(a.z >= MAP_AREA.z0 - 1e-6 || b.z >= MAP_AREA.z1).toBe(true);
        expect(b.x <= MAP_AREA.x1 + 1e-6 || a.x <= MAP_AREA.x0).toBe(true);
        expect(b.z <= MAP_AREA.z1 + 1e-6 || a.z <= MAP_AREA.z0).toBe(true);
      }
      expect(v).toEqual(wholeCity(s));
    }
  });

  it('zooms about the pointer', () => {
    const s = sizes[2]!;
    const v = { x: 0, z: 350, scale: 2 };
    const before = toWorld(v, s, 600, 200);
    const after = toWorld(zoomAt(v, s, 600, 200, 1.5), s, 600, 200);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.z).toBeCloseTo(before.z, 6);
  });

  it('shows every name at the default zoom, with none overlapping', () => {
    for (const s of sizes) {
      // A generous guess at the width of 13 px text.
      const placed = placeLabels(wholeCity(s), s, (l) => l.text.length * 6.6);
      expect(placed.map((p) => p.label.text)).toEqual(LABELS.map((l) => l.text));
      placed.forEach((a, i) => {
        expect(a.x - a.w / 2).toBeGreaterThanOrEqual(0);
        expect(a.x + a.w / 2).toBeLessThanOrEqual(s.w);
        for (const b of placed.slice(i + 1)) {
          expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= LABEL_HEIGHT).toBe(true);
        }
      });
    }
  });

  it('puts a marker clicked in the bay on dry land', () => {
    expect(onLand(200, -80)).toEqual({ x: 200, z: 0 });
    expect(onLand(3, -50)).toEqual({ x: 3, z: -50 });
    expect(onLand(900, 900)).toEqual({ x: 394, z: 794 });
  });

  it('turns the minimap with the camera and holds far things at the rim', () => {
    const p = { x: 0, y: 0 };
    onMinimap(0, -50, 0, 1, 80, p);
    expect([p.x, p.y]).toEqual([0, -50]);
    // Looking west, west is up and north is to the right.
    onMinimap(-50, 0, Math.PI / 2, 1, 80, p);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(-50);
    onMinimap(0, -50, Math.PI / 2, 1, 80, p);
    expect(p.x).toBeCloseTo(50);
    onMinimap(300, 400, 0, 1, 80, p);
    expect(p.x).toBeCloseTo(48);
    expect(p.y).toBeCloseTo(64);
  });

  it('draws the city with real numbers only', () => {
    let calls = 0;
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: () => (...args: unknown[]) => {
        calls++;
        for (const a of args) if (typeof a === 'number') expect(Number.isFinite(a)).toBe(true);
      },
      set: (_, key, value) => {
        if (key === 'fillStyle' || key === 'strokeStyle') expect(value).toMatch(/^(#|rgb)/);
        return true;
      },
    });
    drawCity(ctx as unknown as CanvasRenderingContext2D);
    expect(calls).toBeGreaterThan(BUILDINGS.length);
  });
});
