import { describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS, completeBindings, rebind } from '@/game/core/bindings';
import { InputManager, LOCK_UP, STICK_RADIUS, STICK_RUN, deadzone, followThumb, steerCurve } from '@/game/core/input';
import { damp } from '@/game/core/cameraRig';

describe('changing keys', () => {
  it('sets a free key', () => {
    expect(rebind(DEFAULT_BINDINGS, 'crouch', 'KeyX').crouch).toBe('KeyX');
  });
  it('swaps when the key is taken', () => {
    const next = rebind(DEFAULT_BINDINGS, 'forward', 'KeyS');
    expect([next.forward, next.back]).toEqual(['KeyS', 'KeyW']);
  });
  it('never gives away the pause key', () => {
    expect(rebind(DEFAULT_BINDINGS, 'forward', 'Escape')).toEqual(DEFAULT_BINDINGS);
  });
});

it('ignores stick drift and keeps full range', () => {
  expect(deadzone(0.1, 0.05)).toEqual({ x: 0, y: 0 });
  expect(deadzone(1, 0).x).toBeCloseTo(1);
  expect(Math.hypot(...Object.values(deadzone(1, 1)))).toBeCloseTo(1);
});

it('smooths by the same amount at 30 and 144 frames a second', () => {
  const after = (fps: number) => {
    let v = 0;
    for (let i = 0; i < fps; i++) v = damp(v, 1, 3, 1 / fps);
    return v;
  };
  expect(after(30)).toBeCloseTo(after(144), 6);
});

describe('touch controls', () => {
  const create = () => new InputManager({ bindings: () => DEFAULT_BINDINGS, active: () => true, onAction: () => {} });

  it('walks forward when the thumb moves up, and runs only past the ring', () => {
    const input = create();
    expect(input.touchStick(0, -STICK_RADIUS)).toBe(false);
    expect(input.sample(1 / 60)).toMatchObject({ moveX: 0, moveY: 1, sprint: false });
    expect(input.touchStick(0, -STICK_RADIUS * STICK_RUN)).toBe(true);
    expect(input.sample(1 / 60)).toMatchObject({ moveY: 1, sprint: true });
    input.touchStick(STICK_RADIUS / 2, 0);
    const half = input.sample(1 / 60).moveX;
    expect(half).toBeGreaterThan(0.2);
    expect(half).toBeLessThan(0.8);
  });

  it('turns the camera once for each drag', () => {
    const input = create();
    input.touchLook(10, 0);
    input.touchLook(10, 0);
    const first = input.sample(1 / 60).lookX;
    expect(first).toBeGreaterThan(0);
    expect(input.sample(1 / 60).lookX).toBe(0);
  });

  it('turns further for a fast swipe than for a slow drag', () => {
    const turn = (ms?: number) => {
      const input = create();
      input.touchLook(40, 0, ms);
      return input.sample(1 / 60).lookX;
    };
    expect(turn(200)).toBeCloseTo(turn());
    expect(turn(10)).toBeGreaterThan(turn() * 1.5);
    // Two events in the same millisecond must not spin the camera.
    expect(turn(0)).toBeLessThan(turn() * 2);
  });

  it('moves the stick after a thumb that goes too far, so turning back is short', () => {
    const stick = { x: 100, y: 100 };
    followThumb(stick, 140, 100);
    expect(stick).toEqual({ x: 100, y: 100 });
    followThumb(stick, 400, 100);
    expect(stick.y).toBe(100);
    expect(400 - stick.x).toBeGreaterThanOrEqual(STICK_RADIUS * STICK_RUN);
    expect(create().touchStick(400 - stick.x, 0)).toBe(true);
    // Still walking left after moving back less than two thumb widths.
    expect(400 - stick.x).toBeLessThan(STICK_RADIUS * 2);
  });

  it('leaves room to reach the running lock', () => {
    const stick = { x: 100, y: 300 };
    followThumb(stick, 100, 100);
    expect(stick.y - 100).toBeGreaterThan(LOCK_UP);
  });

  it('never jumps while a run bends into a turn', () => {
    const stick = { x: 200, y: 300 };
    let before = 200;
    for (let x = 200; x <= 300; x++) {
      followThumb(stick, x, 180);
      expect(Math.abs(stick.x - before)).toBeLessThan(6);
      before = stick.x;
    }
  });

  it('steers a little near the middle of the bar and fully near its ends', () => {
    expect(steerCurve(0.03)).toBe(0);
    expect(steerCurve(0.25)).toBeGreaterThan(0.05);
    expect(steerCurve(0.25)).toBeLessThan(0.3);
    expect(steerCurve(0.8)).toBe(1);
    expect(steerCurve(-0.5)).toBeCloseTo(-steerCurve(0.5));
    const input = create();
    input.touchSteer(-0.4);
    input.sample(1 / 60);
    expect(input.car.steer).toBeCloseTo(-0.4);
    input.releaseTouch();
    input.sample(1 / 60);
    expect(input.car.steer).toBeCloseTo(0);
  });

  it('steers and brakes with the car buttons, and lets go of them', () => {
    const input = create();
    input.touchStick(-STICK_RADIUS, 0);
    input.touchPedal(1);
    input.touchHandbrake(true);
    input.sample(1 / 60);
    expect(input.car).toEqual({ throttle: 1, steer: -1, handbrake: true });
    input.releaseTouch();
    input.sample(1 / 60);
    expect(input.car).toMatchObject({ handbrake: false });
    expect(Math.hypot(input.car.throttle, input.car.steer)).toBe(0);
  });

  it('lets go of everything when the controls disappear', () => {
    const input = create();
    input.touchStick(0, -200);
    input.touchFocus(true);
    input.touchLook(50, 50);
    input.releaseTouch();
    const f = input.sample(1 / 60);
    expect(Math.hypot(f.moveX, f.moveY, f.lookX, f.lookY)).toBe(0);
    expect([f.sprint, f.focus]).toEqual([false, false]);
  });
});

describe('auto walk', () => {
  const create = (driving = { on: false }) => {
    const seen: string[] = [];
    const input = new InputManager({ bindings: () => DEFAULT_BINDINGS, active: () => true, driving: () => driving.on, onAuto: (a) => seen.push(a), onAction: () => {} });
    return { input, seen, driving };
  };

  it('walks, then runs, then stops', () => {
    const { input, seen } = create();
    input.pressAuto();
    expect(input.sample(1 / 60)).toMatchObject({ moveX: 0, moveY: 1, sprint: false });
    input.pressAuto();
    expect(input.sample(1 / 60)).toMatchObject({ moveY: 1, sprint: true });
    input.pressAuto();
    expect(input.sample(1 / 60)).toMatchObject({ moveY: 0, sprint: false });
    expect(seen).toEqual(['walk', 'run', 'off']);
  });

  it('stops when a screen opens, when the controls go, and at the wheel', () => {
    for (const stop of ['clear', 'releaseTouch', 'stopAuto'] as const) {
      const { input } = create();
      input.pressAuto();
      input[stop]();
      expect(input.sample(1 / 60).moveY).toBe(0);
    }
    const { input, driving } = create();
    input.pressAuto();
    driving.on = true;
    input.sample(1 / 60);
    expect(input.car.throttle).toBe(0);
    input.pressAuto();
    driving.on = false;
    expect(input.sample(1 / 60).moveY).toBe(0);
  });

  it('gets a free key when the player already uses its usual one', () => {
    const keys = completeBindings({ ...DEFAULT_BINDINGS, auto: undefined, crouch: 'KeyT' });
    expect(keys.crouch).toBe('KeyT');
    expect(new Set(Object.values(keys)).size).toBe(Object.keys(keys).length);
  });
});
