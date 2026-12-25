import { describe, expect, it } from 'vitest';
import { GUARD, RESTRICTED, ROUTES, SOLIDS, type Seen, canHear, canSee, createGuard, crosses, inRect, move, provoke, think } from '@/game/ai/guardSim';
import { EDGES, NODES, ROAD_HALF } from '@/game/world/city';

const open = () => true;
const wall = () => false;
const quiet = { n: 0, x: 0, z: 0, radius: 0 };
const at = (x: number, z: number, more: Partial<Seen> = {}): Seen => ({ x, y: 0, z, speed: 0, crouching: false, ...more });
/** A guard in open yard, facing north. */
const guard = () => Object.assign(createGuard(4), { x: 332, z: 205, yaw: 0 });

describe('guards', () => {
  it('sees in front, not behind and not through a wall', () => {
    expect(canSee(guard(), at(332, 193), open)).toBe(true);
    expect(canSee(guard(), at(332, 212), open)).toBe(false);
    expect(canSee(guard(), at(332, 193), wall)).toBe(false);
    expect(canSee(guard(), at(332, 205 - GUARD.sight - 1), open)).toBe(false);
  });

  it('sees less far when the player crouches', () => {
    expect(canSee(guard(), at(332, 190, { crouching: true }), open)).toBe(false);
    expect(canSee(guard(), at(332, 198, { crouching: true }), open)).toBe(true);
  });

  it('hears running behind him, but not crouching', () => {
    expect(canHear(guard(), at(332, 214, { speed: 5.2 }))).toBe(true);
    expect(canHear(guard(), at(332, 214, { speed: 2.2 }))).toBe(false);
    expect(canHear(guard(), at(332, 206, { speed: 1.2, crouching: true }))).toBe(false);
  });

  it('goes to look at a loud noise', () => {
    const g = guard();
    think(g, at(0, 50), { n: 1, x: 350, z: 210, radius: 40 }, open, 0.1);
    expect([g.mood, g.lastX, g.lastZ]).toEqual(['suspicious', 350, 210]);
  });

  it('leaves people outside the yard alone', () => {
    const g = Object.assign(guard(), { x: 303, z: 180, yaw: Math.PI / 2 });
    for (let i = 0; i < 50; i++) think(g, at(296, 180), quiet, open, 0.1);
    expect(g.mood).toBe('calm');
  });

  it('goes from calm to suspicious to alert, then gives up and patrols again', () => {
    const g = guard();
    const moods = [g.mood];
    const run = (p: Seen, seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) {
        if (i % 6 === 0) think(g, p, quiet, open, 0.1);
        move(g, 1 / 60);
        if (moods.at(-1) !== g.mood) moods.push(g.mood);
      }
    };
    run(at(332, 192), 4);
    expect(moods).toEqual(['calm', 'suspicious', 'alert']);
    run(at(0, 50), 40);
    expect(moods).toEqual(['calm', 'suspicious', 'alert', 'suspicious', 'calm']);
    const stop = g.stop;
    run(at(0, 50), 40);
    expect(g.stop).not.toBe(stop);
  });

  it('patrols clear of solid things and inside the yard, and the yard is clear of roads', () => {
    expect(SOLIDS.length).toBeGreaterThanOrEqual(4);
    for (const route of ROUTES) {
      route.forEach(([x, z], i) => {
        const [nx, nz] = route[(i + 1) % route.length]!;
        expect(inRect(RESTRICTED, x, z)).toBe(true);
        for (const r of SOLIDS) expect(crosses(r, x, z, nx, nz)).toBe(false);
      });
    }
    const wide = { x0: RESTRICTED.x0 - ROAD_HALF, x1: RESTRICTED.x1 + ROAD_HALF, z0: RESTRICTED.z0 - ROAD_HALF, z1: RESTRICTED.z1 + ROAD_HALF };
    for (const e of EDGES.filter((e) => !e.under)) {
      const [a, b] = [NODES[e.a]!, NODES[e.b]!];
      expect(crosses(wide, a.x, a.z, b.x, b.z)).toBe(false);
    }
  });

  it('chases round the crane legs without entering them', () => {
    for (const [sx, sz, tx, tz] of [[322.5, 170, 322.5, 186], [310, 178.5, 355, 178.5], [315, 171, 350, 202]] as const) {
      const g = Object.assign(guard(), { x: sx, z: sz });
      provoke(g, tx, tz);
      for (let i = 0; i < 60 * 25; i++) {
        move(g, 1 / 60);
        for (const r of SOLIDS) expect(inRect(r, g.x, g.z, -0.02)).toBe(false);
      }
      expect(Math.hypot(g.x - tx, g.z - tz)).toBeLessThan(1.2);
    }
  });
});
