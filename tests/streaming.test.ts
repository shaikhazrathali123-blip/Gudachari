import { afterEach, describe, expect, it } from 'vitest';
import { DISTRICTS, type DistrictId, EDGES, NODES, distanceTo, districtAt } from '@/game/world/city';
import { LOAD_DISTANCE, Streamer, UNLOAD_DISTANCE } from '@/game/world/streaming';
import { WEATHER_CYCLE, driftWeather, resetWeather, weather } from '@/game/world/weather';

const FRAME = 1 / 60;
const SPEED = 30;

/** Loading with pretend work and a pretend clock, so results do not depend on this computer. */
function fake(steps = 30, stepMs = 0.4) {
  let clock = 0;
  const live = new Set<DistrictId>();
  let changes = 0;
  const streamer = new Streamer(
    function* (id) {
      for (let i = 0; i < steps; i++) {
        clock += stepMs;
        yield;
      }
      live.add(id);
      changes += 1;
      return () => {
        live.delete(id);
        changes += 1;
      };
    },
    () => clock,
  );
  return { streamer, live, changes: () => changes, clock: () => clock };
}

/** Every road, there and back, in an order that never jumps. */
function wholeGrid(): number[] {
  const roads = EDGES.map((e) => [e.a, e.b] as const);
  const next = new Map<number, [number, number][]>();
  roads.forEach(([a, b], i) => {
    next.set(a, [...(next.get(a) ?? []), [b, i]]);
    next.set(b, [...(next.get(b) ?? []), [a, i]]);
  });
  const used = new Set<number>();
  const path: number[] = [];
  const visit = (n: number) => {
    path.push(n);
    for (const [to, road] of next.get(n)!) {
      if (used.has(road)) continue;
      used.add(road);
      visit(to);
      path.push(n);
    }
  };
  visit(0);
  expect(used.size).toBe(EDGES.length);
  return path;
}

function follow(path: readonly number[], each: (x: number, z: number, y: number) => void) {
  for (let i = 1; i < path.length; i++) {
    const a = NODES[path[i - 1]!]!;
    const b = NODES[path[i]!]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (SPEED * FRAME)));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      each(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, a.y + (b.y - a.y) * t);
    }
  }
}

describe('choosing districts', () => {
  it('has the right districts loaded on every road at 30 m/s', () => {
    const { streamer } = fake();
    streamer.settle(NODES[0]!.x, NODES[0]!.z);
    let nearestMissing = Infinity;
    follow(wholeGrid(), (x, z, y) => {
      streamer.update(x, z, 2.5);
      expect(streamer.has(districtAt(x, y, z))).toBe(true);
      for (const id of DISTRICTS) if (!streamer.has(id)) nearestMissing = Math.min(nearestMissing, distanceTo(id, x, z));
    });
    // 185 m is where a lamp post is about one pixel wide. Nothing else changes when a district loads.
    expect(nearestMissing).toBeGreaterThan(185);
    expect(nearestMissing).toBeLessThanOrEqual(LOAD_DISTANCE);
  });

  it('does not load and unload again while weaving along any border', () => {
    for (const id of DISTRICTS) {
      for (const limit of [LOAD_DISTANCE, UNLOAD_DISTANCE]) {
        // Walks east until exactly this far from the district, then weaves 25 m to either side.
        const { streamer, changes } = fake();
        let x = 0;
        while (x < 2000 && distanceTo(id, x, 400) < limit) x += 1;
        streamer.settle(x, 400);
        for (let t = 0; t < 10; t += FRAME) streamer.update(x + 25 * Math.sin(t * 2), 400, 2.5);
        const settled = changes();
        for (let t = 10; t < 120; t += FRAME) streamer.update(x + 25 * Math.sin(t * 2), 400, 2.5);
        expect(changes()).toBe(settled);
      }
    }
  });

  it('never spends more than its budget and one step in a frame', () => {
    const { streamer, clock } = fake(200, 0.4);
    let worst = 0;
    follow([0, 1, 2, 3, 4, 5, 6, 7, 8], (x, z) => {
      const before = clock();
      streamer.update(x, z, 2.5);
      worst = Math.max(worst, clock() - before);
    });
    expect(worst).toBeGreaterThan(2);
    expect(worst).toBeLessThanOrEqual(2.5 + 0.4);
  });

  it('still makes progress when one step is over the budget', () => {
    const { streamer } = fake(5, 50);
    for (let i = 0; i < 100; i++) streamer.update(0, 100, 2.5);
    expect(streamer.has('harbour')).toBe(true);
  });

  it('settles completely from any state, and takes everything away at the end', () => {
    const { streamer, live } = fake();
    streamer.update(-380, 60, 1);
    for (const n of [...NODES, ...[...NODES].reverse()]) {
      streamer.settle(n.x, n.z);
      for (const id of DISTRICTS) {
        const d = distanceTo(id, n.x, n.z);
        if (d < LOAD_DISTANCE) expect(streamer.has(id)).toBe(true);
        if (d > UNLOAD_DISTANCE) expect(streamer.has(id)).toBe(false);
      }
      expect(live.size).toBe(streamer.count);
    }
    streamer.update(380, 60, 0);
    streamer.dispose();
    expect(live.size).toBe(0);
  });
});

describe('weather', () => {
  afterEach(resetWeather);

  it('changes slowly, the same at every frame rate, between dry and heavy', () => {
    const after = (fps: number, seconds: number) => {
      resetWeather();
      for (let i = 0; i < fps * seconds; i++) driftWeather(1 / fps);
      return weather.rain;
    };
    expect(after(30, 150)).toBeCloseTo(after(144, 150), 5);
    resetWeather();
    let [low, high, fastest, last] = [1, 0, 0, weather.rain];
    for (let i = 0; i < WEATHER_CYCLE * 60; i++) {
      driftWeather(FRAME);
      low = Math.min(low, weather.rain);
      high = Math.max(high, weather.rain);
      fastest = Math.max(fastest, Math.abs(weather.rain - last) / FRAME);
      last = weather.rain;
    }
    expect(low).toBe(0);
    expect(high).toBe(1);
    expect(fastest).toBeLessThan(0.02);
    resetWeather();
    expect(weather.rain).toBe(1);
  });
});
