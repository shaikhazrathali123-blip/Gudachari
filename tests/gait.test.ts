import { describe, expect, it } from 'vitest';
import { type Legs, type LegPose, type Mix, type Pose, type Heading, blink, finish, glance, headTurn, lean, pace, pose, reach, steer, strideAt, toTurn } from '@/game/player/gait';

const legs: Legs = { thigh: 0.39, shin: 0.396, ankle: 0.09, heel: 0.055, ball: 0.127, ballHeight: 0.02, toes: 0.06, side: 0.097 };
const WALK: Mix = { move: 1, run: 0, crouch: 0, stride: 1 };
const RUN: Mix = { move: 1, run: 1, crouch: 0, stride: 1 };
const CROUCH: Mix = { move: 1, run: 0, crouch: 1, stride: 1 };
const around = Array.from({ length: 240 }, (_, i) => (i / 240) * Math.PI * 2);
/** Highest place the left and the right foot let the hips be. A hip is lifted or dropped when the hips tip. */
const lowest = (p: Pose) => Math.max(reach(legs, p.left) + legs.side * Math.sin(p.sway), reach(legs, p.right) - legs.side * Math.sin(p.sway));
const forward = (p: LegPose) => legs.thigh * Math.sin(p.hip) + legs.shin * Math.sin(p.hip + p.knee);

describe('walking', () => {
  it.each([['walk', WALK], ['run', RUN], ['crouch', CROUCH]])('%s keeps the feet on or above the ground and the knees bending the right way', (_, m) => {
    for (const a of around) {
      const p = pose(a, m, legs);
      expect(p.hips).toBeGreaterThanOrEqual(lowest(p) - 1e-9);
      expect(Math.max(p.left.knee, p.right.knee)).toBeLessThanOrEqual(0);
    }
  });

  it('always has a foot down when walking, and leaves the ground when running', () => {
    const gap = (m: Mix) => Math.max(...around.map((a) => { const p = pose(a, m, legs); return p.hips - lowest(p); }));
    expect(gap(WALK)).toBeLessThan(1e-9);
    expect(gap(RUN)).toBeGreaterThan(0.02);
  });

  it.each([['slow walk', { ...WALK, stride: strideAt(0.8, 1.9) }, 0.8, 0.5], ['walk', WALK, 1.9, 0.5], ['brisk walk', { move: 1, run: 0.6 / 3.3, crouch: 0, stride: 1 }, 2.5, 0.42], ['fastest walk', { move: 1, run: 1.1 / 3.3, crouch: 0, stride: 1 }, 3, 0.36], ['run', RUN, 5.2, 0.2], ['crouch', CROUCH, 1.2, 0.55]])('%s never slides the foot that is on the ground', (_, m, speed, share) => {
    const rate = pace(speed, m);
    // The part of the foot that touches: the heel with the toes up, or the ball with the heel up.
    const mark = (a: number) => {
      const whole = pose(a, m, legs);
      const p = whole.left;
      const tilt = p.hip + p.knee + p.ankle;
      const end = tilt < 0 ? legs.ball : -legs.heel;
      const above = tilt < 0 ? legs.ankle - legs.ballHeight : legs.ankle;
      return forward(p) - legs.side * Math.sin(whole.twist) + end * Math.cos(tilt) + above * Math.sin(tilt) - end + (speed * a) / rate;
    };
    for (let a = 0; a < share * Math.PI * 2; a += 0.05) expect(Math.abs(mark(a) - mark(0))).toBeLessThan(0.002);
  });

  it('steps about as often as a person does', () => {
    expect(pace(1.9, WALK) / Math.PI).toBeLessThan(2.6);
    expect(pace(5.2, RUN) / Math.PI).toBeLessThan(3.2);
  });

  it('nearly straightens the knee that carries the weight, and bends it well to swing through', () => {
    const knees = around.map((a) => -pose(a, WALK, legs).left.knee);
    expect(Math.min(...knees.slice(48, 96))).toBeLessThan(0.23);
    expect(Math.max(...knees)).toBeGreaterThan(0.9);
  });

  it('bends the toes when pushing off, and not while the foot is flat', () => {
    expect(pose(Math.PI * 1.08, WALK, legs).left.toes).toBeGreaterThan(0.6);
    expect(pose(Math.PI * 0.4, WALK, legs).left.toes).toBe(0);
  });

  it('takes shorter steps when slow', () => {
    expect(strideAt(0.8, 1.9)).toBeLessThan(0.7);
    expect(strideAt(3, 1.9)).toBe(1);
  });

  it('finishes the last step after stopping, forwards and only once', () => {
    let phase = 2.6;
    let total = 0;
    for (let i = 0; i < 180; i++) {
      const more = finish(phase, WALK, 1 / 60);
      expect(more).toBeGreaterThanOrEqual(0);
      phase += more;
      total += more;
    }
    expect(total).toBeGreaterThan(0.5);
    expect(total).toBeLessThan(Math.PI);
    expect(finish(phase, WALK, 1 / 60)).toBeLessThan(1e-3);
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
    const still: Mix = { move: 0, run: 0, crouch: 0, stride: 1 };
    expect(JSON.stringify(pose(1, still, legs))).toBe(JSON.stringify(pose(4, still, legs)));
    expect(pose(0, { ...still, crouch: 1 }, legs).hips).toBeLessThan(pose(0, still, legs).hips - 0.25);
  });
});

describe('turning', () => {
  const run = (target: number, fps: number, seconds: number, seen?: (h: Heading) => void) => {
    const h: Heading = { angle: 0, rate: 0, target };
    for (let i = 0; i < seconds * fps; i++) {
      steer(h, 1 / fps);
      seen?.(h);
    }
    return h;
  };

  it('starts gently, never goes too far, and arrives', () => {
    let before = 0;
    const first = run(1.5, 60, 1 / 60);
    expect(first.angle).toBeLessThan(0.05);
    const end = run(1.5, 60, 1, (h) => {
      expect(h.angle).toBeGreaterThanOrEqual(before);
      expect(h.angle).toBeLessThanOrEqual(1.5);
      before = h.angle;
    });
    expect(end.angle).toBeCloseTo(1.5, 2);
  });

  it('is the same at every frame rate, and takes the short way round', () => {
    expect(run(1.5, 30, 0.2).angle).toBeCloseTo(run(1.5, 120, 0.2).angle, 6);
    const h: Heading = { angle: 3, rate: 0, target: -3 };
    expect(toTurn(h)).toBeCloseTo(Math.PI * 2 - 6);
    let fastest = 0;
    run(3, 60, 1.5, (x) => { fastest = Math.max(fastest, x.rate); });
    expect(fastest).toBeLessThan(9);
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
