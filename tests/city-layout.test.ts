import { describe, expect, it } from 'vitest';
import * as C from '@/game/world/city';
import { LEVELS } from '@/game/world/levels';
import type { BoxSpec } from '@/game/world/testArea';
import { seeded } from './harness';

type Rect = C.Rect;
const inside = (r: Rect, x: number, z: number, room = 0) => x >= r.x0 - room && x <= r.x1 + room && z >= r.z0 - room && z <= r.z1 + room;
const touch = (a: Rect, b: Rect, room = 0) => a.x0 < b.x1 + room && a.x1 > b.x0 - room && a.z0 < b.z1 + room && a.z1 > b.z0 - room;
/** The floor plan of an upright box, and how high it reaches. */
const plan = (b: BoxSpec) => {
  const [x, y, z] = b.position;
  const [w, h, d] = b.size;
  return { id: b.id, x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0: y - h / 2, y1: y + h / 2 };
};
type Plan = ReturnType<typeof plan>;
const SOLIDS: Plan[] = Object.values(C.DISTRICT_BOXES).flat().map(plan);
/** Things a person or a vehicle could bump into. The crane's arm hangs 46 metres up. */
const LOW = SOLIDS.filter((s) => s.y0 < C.heightAt((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2) + 6);
const LIVING = C.DISTRICTS.filter((d) => d !== 'tunnels');
/** The driving surface of every street, squares at the crossings included. */
const STREETS: (Rect & { name: string })[] = C.EDGES.flatMap((e, i) => {
  if (e.under) return [];
  const [a, b] = [C.NODES[e.a]!, C.NODES[e.b]!];
  // The short way in to a ramp is as wide as the ramp.
  const half = e.length < 11 ? C.TUNNEL.halfWidth : C.ROAD_HALF;
  const grid = e.length >= 11 ? half : 0;
  const alongX = Math.abs(a.x - b.x) > 1;
  const [px, pz] = alongX ? [grid, half] : [half, grid];
  return [{
    name: `street ${i}`,
    x0: Math.min(a.x, b.x) - px, x1: Math.max(a.x, b.x) + px, z0: Math.min(a.z, b.z) - pz, z1: Math.max(a.z, b.z) + pz,
  }];
});

describe('districts and landmarks', () => {
  it('covers about 800 by 800 metres', () => {
    for (const side of [C.CITY.x1 - C.CITY.x0, C.CITY.z1 - C.CITY.z0]) {
      expect(side).toBeGreaterThan(760);
      expect(side).toBeLessThan(840);
    }
  });

  it.each(LIVING)('%s has buildings, and one landmark inside it that is taller than all of them', (id) => {
    const marks = C.LANDMARKS.filter((l) => l.district === id);
    expect(marks).toHaveLength(1);
    const mark = marks[0]!;
    expect(C.districtAt(mark.x, 0, mark.z)).toBe(id);
    for (const p of mark.parts) {
      const corners = [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const;
      for (const [sx, sz] of corners) expect(C.districtAt(p.x + (sx * p.w) / 2, 0, p.z + (sz * p.d) / 2)).toBe(id);
    }
    const top = (parts: readonly C.Part[]) => Math.max(...parts.map((p) => p.y + p.h));
    const buildings = C.BUILDINGS.filter((b) => b.district === id);
    expect(buildings.length).toBeGreaterThan(8);
    expect(top(mark.parts)).toBeGreaterThan(top(buildings) + 10);
    expect(mark.light.y).toBeGreaterThan(top(buildings));
    expect(mark.light.y).toBeLessThanOrEqual(top(mark.parts));
  });

  it('has an area for every place, and districtAt agrees with it', () => {
    const random = seeded(3);
    for (let n = 0; n < 20_000; n++) {
      const x = C.CITY.x0 + random() * (C.CITY.x1 - C.CITY.x0);
      const z = C.CITY.z0 + random() * (C.CITY.z1 - C.CITY.z0);
      const owners = LIVING.filter((d) => C.DISTRICT_AREAS[d].some((r) => inside(r, x, z)));
      expect(owners, `${x}, ${z}`).toEqual([C.districtAt(x, 0, z)]);
      expect(C.distanceTo(owners[0]!, x, z)).toBe(0);
    }
  });

  it('counts every tunnel floor as part of the tunnels', () => {
    for (const b of C.TUNNEL_BOXES.filter((t) => t.kind === 'ground' || t.kind === 'ramp').map(plan)) {
      for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z1], [b.x0, b.z1], [b.x1, b.z0]] as const) {
        expect(C.districtAt(x, -C.TUNNEL.depth, z)).toBe('tunnels');
        expect(C.distanceTo('tunnels', x, z), b.id).toBeLessThan(0.6);
      }
    }
  });

  it('keeps each solid thing within the area that loads it', () => {
    for (const id of C.DISTRICTS) {
      for (const b of C.DISTRICT_BOXES[id].map(plan)) {
        const held = C.DISTRICT_AREAS[id].some((r) => b.x0 >= r.x0 - 1 && b.x1 <= r.x1 + 1 && b.z0 >= r.z0 - 1 && b.z1 <= r.z1 + 1);
        expect(held, `${b.id} in ${id}`).toBe(true);
      }
    }
  });

  it('uses every id once', () => {
    const ids = [...C.CITY_BOXES, ...Object.values(C.DISTRICT_BOXES).flat()].map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(C.LANDMARKS.map((l) => l.id)).size).toBe(C.LANDMARKS.length);
  });

  it('has only real sizes', () => {
    for (const b of [...C.CITY_BOXES, ...Object.values(C.DISTRICT_BOXES).flat()]) {
      for (const n of b.size) expect(n, b.id).toBeGreaterThan(0.05);
      for (const n of [...b.position, ...b.rotation]) expect(Number.isFinite(n), b.id).toBe(true);
    }
  });
});

describe('solid things', () => {
  it('stand inside the city walls', () => {
    for (const s of SOLIDS) expect(s.x0 > C.CITY.x0 && s.x1 < C.CITY.x1 && s.z0 > C.CITY.z0 && s.z1 < C.CITY.z1, s.id).toBe(true);
  });

  it('keep off the streets, the ramps and the pier yard', () => {
    const yard = { x0: -36, x1: 36, z0: -70, z1: 42, name: 'pier yard' };
    const open = [...STREETS, ...C.HOLES.map((h, i) => ({ ...h, name: `ramp ${i}` })), yard];
    const bad = LOW.flatMap((s) => open.filter((r) => touch(s, r)).map((r) => `${s.id} on ${r.name}`));
    expect(bad).toEqual([]);
  });

  it('do not overlap, apart from the parts of one landmark', () => {
    const own = (id: string) => C.LANDMARKS.find((l) => id.startsWith(l.id))?.id;
    const bad: string[] = [];
    SOLIDS.forEach((a, i) => SOLIDS.slice(i + 1).forEach((b) => {
      if (own(a.id) && own(a.id) === own(b.id)) return;
      if (touch(a, b) && a.y0 < b.y1 && a.y1 > b.y0) bad.push(`${a.id} and ${b.id}`);
    }));
    expect(bad).toEqual([]);
  });

  it('do not reach down into the tunnels', () => {
    const roofs = C.TUNNEL_BOXES.map(plan);
    for (const s of SOLIDS) for (const t of roofs) expect(touch(s, t) && s.y0 < Math.min(t.y1, -0.5), `${s.id} in ${t.id}`).toBe(false);
  });

  it('reach the ground all the way round', () => {
    for (const b of [...C.BUILDINGS, ...C.CONTAINERS]) {
      for (const sx of [-0.5, 0, 0.5]) for (const sz of [-0.5, 0, 0.5]) {
        const ground = C.heightAt(b.x + sx * b.w, b.z + sz * b.d);
        expect(b.y).toBeLessThanOrEqual(ground);
        expect(b.y + b.h).toBeGreaterThan(ground + 2.5);
      }
    }
  });
});

describe('ground', () => {
  it('covers the city once, with openings only for the ramps', () => {
    const random = seeded(11);
    for (let n = 0; n < 60_000; n++) {
      const x = C.CITY.x0 + random() * (C.CITY.x1 - C.CITY.x0);
      const z = C.CITY.z0 + random() * (C.CITY.z1 - C.CITY.z0);
      const covers = [...C.FLAT_GROUND, C.HILL_AREA].filter((r) => inside(r, x, z)).length;
      expect(covers, `${x}, ${z}`).toBe(C.HOLES.some((h) => inside(h, x, z)) ? 0 : 1);
    }
  });

  it('has the exact area too, so no thin gap is missed', () => {
    const area = (r: Rect) => (r.x1 - r.x0) * (r.z1 - r.z0);
    const sum = (rs: readonly Rect[]) => rs.reduce((n, r) => n + area(r), 0);
    expect(sum(C.FLAT_GROUND) + area(C.HILL_AREA) + sum(C.HOLES)).toBeCloseTo(area(C.CITY), 3);
  });

  it('is level all along the edge of the hill, so there is no step', () => {
    const { x0, x1, z0, z1 } = C.HILL_AREA;
    const v = C.TERRAIN.vertices;
    let edge = 0;
    for (let i = 0; i < v.length; i += 3) {
      const [x, y, z] = [v[i]!, v[i + 1]!, v[i + 2]!];
      expect(Math.abs(y - C.heightAt(x, z))).toBeLessThan(0.001);
      if (x > x0 && x < x1 && z > z0 && z < z1) continue;
      edge += 1;
      expect(y).toBe(0);
    }
    expect(edge).toBeGreaterThan(200);
  });

  it('has hill triangles that all face up', () => {
    const { vertices: v, indices } = C.TERRAIN;
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i]! * 3, indices[i + 1]! * 3, indices[i + 2]! * 3];
      const up = (v[b + 2]! - v[a + 2]!) * (v[c]! - v[a]!) - (v[b]! - v[a]!) * (v[c + 2]! - v[a + 2]!);
      expect(up).toBeGreaterThan(0);
    }
  });
});

describe('tunnels', () => {
  const boxes = C.TUNNEL_BOXES.filter((b) => b.kind !== 'ramp').map(plan);

  it('have no two walls or ceilings with faces fighting inside each other', () => {
    const bad: string[] = [];
    // Corners of the chamber and the end of each ramp are allowed to join.
    const parts = boxes.filter((b) => !/floor|cut|chamber/.test(b.id));
    for (const a of parts) for (const b of boxes) {
      if (a.id === b.id || /floor|cut/.test(b.id)) continue;
      if (touch(a, b, -0.01) && a.y0 < b.y1 - 0.01 && a.y1 > b.y0 + 0.01) bad.push(`${a.id} and ${b.id}`);
    }
    expect(bad).toEqual([]);
  });

  it('hang every light in open air', () => {
    for (const [x, y, z] of C.TUNNEL_LIGHTS) {
      expect(y).toBeGreaterThan(-C.TUNNEL.depth + 4);
      for (const b of boxes) expect(inside(b, x, z) && y > b.y0 && y < b.y1, b.id).toBe(false);
    }
  });
});

describe('roads', () => {
  it('are one connected network', () => {
    const seen = new Set([0]);
    for (const n of seen) for (const e of C.EDGES) {
      if (e.a === n) seen.add(e.b);
      if (e.b === n) seen.add(e.a);
    }
    expect(seen.size).toBe(C.NODES.length);
  });

  it('have no dead ends on the streets', () => {
    C.NODES.forEach((n, i) => {
      expect(C.EDGES.filter((e) => e.a === i || e.b === i).length, `${n.x}, ${n.z}`).toBeGreaterThan(1);
    });
  });

  it('never climb more steeply than a car can manage', () => {
    let steepest = 0;
    for (const e of C.EDGES) {
      const [a, b] = [C.NODES[e.a]!, C.NODES[e.b]!];
      const flat = Math.hypot(a.x - b.x, a.z - b.z);
      expect(e.length).toBeCloseTo(Math.hypot(flat, a.y - b.y), 6);
      if (e.under) steepest = Math.max(steepest, Math.abs(a.y - b.y) / flat);
      else for (let k = 0; k < flat - 1; k++) {
        const at = (m: number) => C.heightAt(a.x + ((b.x - a.x) * m) / flat, a.z + ((b.z - a.z) * m) / flat);
        steepest = Math.max(steepest, Math.abs(at(k + 1) - at(k)));
      }
    }
    expect(steepest).toBeGreaterThan(0.1);
    expect(steepest).toBeLessThan(0.25);
  });

  it('go over the hill', () => {
    expect(Math.max(...C.NODES.map((n) => n.y))).toBeGreaterThan(8);
  });
});

describe('lamps', () => {
  it('stand on the pavement, point at the road, and keep out of crossings and ramps', () => {
    expect(C.LAMPS.length).toBeGreaterThan(200);
    for (const l of C.LAMPS) {
      const spot = `lamp at ${l.x}, ${l.z}`;
      expect(Math.hypot(l.dx, l.dz)).toBeCloseTo(1, 6);
      expect(STREETS.some((s) => inside(s, l.x, l.z)), spot).toBe(false);
      expect(STREETS.some((s) => inside(s, l.x + l.dx * 3, l.z + l.dz * 3)), spot).toBe(true);
      for (const n of C.NODES) if (n.y >= 0) expect(Math.hypot(n.x - l.x, n.z - l.z), spot).toBeGreaterThan(10);
      expect(C.HOLES.some((h) => inside(h, l.x, l.z, 2)), spot).toBe(false);
    }
  });
});

describe('places to start', () => {
  const all = [...SOLIDS, ...C.CITY_BOXES.filter((b) => b.kind !== 'ground' && b.kind !== 'ramp').map(plan)];

  it('leave room round the player', () => {
    const [x, y, z] = LEVELS.city.spawn;
    expect(all.filter((s) => inside(s, x, z, 0.5) && s.y1 > y).map((s) => s.id)).toEqual([]);
    for (const v of LEVELS.city.vehicles) {
      expect(Math.hypot(v.position[0] - x, v.position[2] - z), v.id).toBeGreaterThan(3);
    }
  });

  it('put each vehicle on a street with nothing in the way', () => {
    expect(LEVELS.city.vehicles).toHaveLength(3);
    for (const v of LEVELS.city.vehicles) {
      const [x, y, z] = v.position;
      expect(Math.abs(y - C.heightAt(x, z)), v.id).toBeLessThan(0.3);
      expect(STREETS.some((s) => inside(s, x, z, -1.1)), v.id).toBe(true);
      expect(all.filter((s) => inside(s, x, z, 3) && s.y1 > 0 && s.y0 < 3).map((s) => s.id), v.id).toEqual([]);
      for (const other of LEVELS.city.vehicles) {
        if (other.id !== v.id) expect(Math.hypot(other.position[0] - x, other.position[2] - z)).toBeGreaterThan(6);
      }
    }
  });
});
