import { describe, expect, it } from 'vitest';
import { OFF_THE_CASE, type Wall, decide, missionFailure, newCombat } from '@/game/ai/combatRules';
import type { LifePerson } from '@/game/ai/life';

const me = { x: 0, y: 0, z: 0, yaw: 0 };
const open: Wall = (_x, _y, _z, _dx, _dy, _dz, max) => max;
const wallAt = (d: number): Wall => (_x, _y, _z, _dx, _dy, _dz, max) => Math.min(d, max);
const person = (id: string, x: number, z: number, more: Partial<LifePerson> = {}): LifePerson => ({
  id, kind: 'pedestrian', x, y: 0, z, yaw: 0, mood: 'calm', armed: false,
  push: () => undefined, hurt: () => undefined, arrest: () => undefined, ...more,
});

describe('shove', () => {
  const shove = (p: LifePerson[], wall = open, yaw = 0) => decide(newCombat(), 'shove', 0, { ...me, yaw }, p, 12, wall);
  it('pushes the nearest person in front, away from the player', () => {
    const r = shove([person('far', 0, -1.5), person('near', 0, -1)]);
    expect(r.target?.id).toBe('near');
    expect(r.dz).toBeCloseTo(-1.5);
    expect(r.heat).toBe(1);
  });
  it('ignores people behind, beside or out of reach', () => {
    expect(shove([person('a', 0, 1), person('b', 1, 0), person('c', 0, -1.7)]).target).toBeNull();
    expect(shove([person('west', -1, 0)], open, Math.PI / 2).target?.id).toBe('west');
  });
  it('does not push anyone through a wall', () => {
    expect(shove([person('a', 0, -1)], wallAt(1)).dz).toBeCloseTo(-0.6);
  });
  it('waits 0.8 seconds', () => {
    const s = newCombat();
    const at = (t: number) => decide(s, 'shove', t, me, [person('a', 0, -1)], 12, open).done;
    expect([at(0), at(0.7), at(0.81)]).toEqual([true, false, true]);
  });
});

describe('arrest', () => {
  const arrest = (p: LifePerson) => decide(newCombat(), 'arrest', 0, me, [p], 12, open);
  it('takes people who are down, calm guards and calm pedestrians', () => {
    expect(arrest(person('a', 0, -1.7, { kind: 'officer', mood: 'down' })).heat).toBe(0);
    expect(arrest(person('a', 0, -1, { kind: 'guard', mood: 'suspicious' }))).toMatchObject({ done: true, heat: 0 });
    expect(arrest(person('a', 0, -1))).toMatchObject({ done: true, heat: 1 });
  });
  it('refuses alert guards, fleeing pedestrians and people too far away', () => {
    expect(arrest(person('a', 0, -1, { kind: 'guard', mood: 'alert' })).target).toBeNull();
    expect(arrest(person('a', 0, -1, { mood: 'fleeing' })).target).toBeNull();
    expect(arrest(person('a', 0, -1.9)).target).toBeNull();
  });
});

describe('fire', () => {
  const guard = { kind: 'guard', armed: true } as const;
  const fire = (p: LifePerson[], wall = open, ammo = 12) => decide(newCombat(), 'fire', 0, me, p, ammo, wall);
  it('hits only the nearest person near the line', () => {
    const r = fire([person('far', 0, -20, guard), person('near', 0.3, -10, guard), person('side', 2, -5, guard)]);
    expect(r).toMatchObject({ ammo: 11, noise: 60, heat: 3 });
    expect(r.target?.id).toBe('near');
  });
  it('stops at walls and at 40 metres', () => {
    expect(fire([person('a', 0, -10, guard)], wallAt(5))).toMatchObject({ target: null, ammo: 11 });
    expect(fire([person('a', 0, -41, guard)]).target).toBeNull();
  });
  it('waits 0.5 seconds and runs out of ammunition', () => {
    const s = newCombat();
    expect(decide(s, 'fire', 0, me, [], 1, open).ammo).toBe(0);
    expect(decide(s, 'fire', 0.4, me, [], 1, open).done).toBe(false);
    expect(decide(s, 'fire', 0.6, me, [person('a', 0, -5)], 0, open)).toMatchObject({ done: false, target: null, noise: 0, ammo: 0 });
  });
  it('raises heat to 3 when anyone is hit', () => {
    expect(fire([person('a', 0, -5)])).toMatchObject({ heat: 3, note: OFF_THE_CASE });
  });
  it('fails the mission only when an unarmed person is shot', () => {
    expect(missionFailure('fire', fire([person('a', 0, -5)]))).toBe(OFF_THE_CASE);
    expect(missionFailure('fire', fire([person('a', 0, -5, guard)]))).toBeNull();
    expect(missionFailure('fire', fire([]))).toBeNull();
    expect(missionFailure('fire', fire([person('a', 0, -5)], open, 0))).toBeNull();
    for (const action of ['shove', 'arrest'] as const) {
      expect(missionFailure(action, decide(newCombat(), action, 0, me, [person('a', 0, -1)], 12, open))).toBeNull();
    }
  });
});
