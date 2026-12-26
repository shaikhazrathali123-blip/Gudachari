import { describe, expect, it } from 'vitest';
import { type Legs, type LegPose, type Mix, blink, glance, headTurn, lean, pace, pose, reach } from '@/game/player/gait';

const legs: Legs = { thigh: 0.39, shin: 0.396, ankle: 0.09, heel: 0.055, toe: 0.17 };
const WALK: Mix = { move: 1, run: 0, crouch: 0 };
const RUN: Mix = { move: 1, run: 1, crouch: 0 };
const CROUCH: Mix = { move: 1, run: 0, crouch: 1 };
const around = Array.from({ length: 240 }, (_, i) => (i / 240) * Math.PI * 2);
const forward = (p: LegPose) => legs.thigh * Math.sin(p.hip) + legs.shin * Math.sin(p.hip + p.knee);

describe('walking', () => {
  it.each([['walk', WALK], ['run', RUN], ['crouch', CROUCH]])('%s keeps the feet on or above the ground and the knees bending the right way', (_, m) => {
    for (const a of around) {
      const p = pose(a, m, legs);
      expect(p.hips).toBeGreaterThanOrEqual(Math.max(reach(legs, p.left), reach(legs, p.right)) - 1e-9);
      expect(Math.max(p.left.knee, p.right.knee)).toBeLessThanOrEqual(0);
    }
  });

  it('always has a foot down when walking, and leaves the ground when running', () => {
    const gap = (m: Mix) => Math.max(...around.map((a) => { const p = pose(a, m, legs); return p.hips - Math.max(reach(legs, p.left), reach(legs, p.right)); }));
    expect(gap(WALK)).toBeLessThan(1e-9);
    expect(gap(RUN)).toBeGreaterThan(0.02);
  });

  it.each([['walk', WALK, 1.9, 0.5], ['brisk walk', { move: 1, run: 0.6 / 3.3, crouch: 0 }, 2.5, 0.42], ['fastest walk', { move: 1, run: 1.1 / 3.3, crouch: 0 }, 3, 0.36], ['run', RUN, 5.2, 0.2], ['crouch', CROUCH, 1.2, 0.55]])('%s never slides the foot that is on the ground', (_, m, speed, share) => {
    const rate = pace(speed, m);
    // The end of the foot that touches: the heel with the toes up, or the toes with the heel up.
    const mark = (a: number) => {
      const p = pose(a, m, legs).left;
      const tilt = p.hip + p.knee + p.ankle;
      const end = tilt < 0 ? legs.toe : -legs.heel;
      return forward(p) + end * Math.cos(tilt) + legs.ankle * Math.sin(tilt) - end + (speed * a) / rate;
    };
    for (let a = 0; a < share * Math.PI * 2; a += 0.05) expect(Math.abs(mark(a) - mark(0))).toBeLessThan(0.002);
  });

  it('steps about as often as a person does', () => {
    expect(pace(1.9, WALK) / Math.PI).toBeLessThan(2.6);
    expect(pace(5.2, RUN) / Math.PI).toBeLessThan(3.2);
  });

  it('takes the hip forwards with its own leg, and moves the weight over the standing leg', () => {
    const landing = pose(0, WALK, legs);
    // A negative turn brings the left side forwards.
    expect(landing.twist).toBeLessThan(0);
    expect(landing.armLeft).toBeLessThan(landing.armRight);
    const standing = pose(Math.PI * 0.57, WALK, legs);
    expect(standing.shift).toBeLessThan(0);
    expect(standing.sway).toBeLessThan(0);
  });

  it('moves every joint smoothly', () => {
    for (const m of [WALK, RUN, CROUCH]) {
      for (const [i, a] of around.entries()) {
        const [now, next] = [pose(a, m, legs), pose(around[(i + 1) % around.length]!, m, legs)];
        for (const joint of ['hip', 'knee', 'ankle'] as const) expect(Math.abs(now.left[joint] - next.left[joint])).toBeLessThan(0.16);
        expect(Math.abs(now.hips - next.hips)).toBeLessThan(0.01);
      }
    }
  });

  it('stands still at rest, and crouches lower', () => {
    const still: Mix = { move: 0, run: 0, crouch: 0 };
    expect(JSON.stringify(pose(1, still, legs))).toBe(JSON.stringify(pose(4, still, legs)));
    expect(pose(0, { ...still, crouch: 1 }, legs).hips).toBeLessThan(pose(0, still, legs).hips - 0.25);
  });
});

describe('small movements', () => {
  const minute = Array.from({ length: 6000 }, (_, i) => i / 100);

  it('blinks several times a minute, fully, and has open eyes most of the time', () => {
    const closed = minute.map(blink);
    expect(Math.min(...closed)).toBe(0);
    expect(Math.max(...closed)).toBeGreaterThan(0.95);
    expect(closed.filter((v) => v > 0).length / closed.length).toBeLessThan(0.12);
    expect(closed.filter((v, i) => v > 0 && !closed[i - 1]).length).toBeGreaterThan(10);
  });

  it('keeps eyes, weight and head within natural limits', () => {
    for (const t of minute) for (const v of [glance(t, 3), lean(t)]) expect(Math.abs(v)).toBeLessThanOrEqual(1);
    expect(headTurn(0.4, 2)).toBeCloseTo(0.4);
    expect(headTurn(-1.8, 2)).toBeCloseTo(-0.95);
    expect(headTurn(3, 2)).toBe(0);
    expect(headTurn(0.4, 9)).toBe(0);
  });

  it('never moves the weight suddenly', () => {
    for (let i = 1; i < minute.length; i++) expect(Math.abs(lean(minute[i]!) - lean(minute[i - 1]!))).toBeLessThan(0.02);
  });
});
