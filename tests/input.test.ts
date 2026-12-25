import { describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS, rebind } from '@/game/core/bindings';
import { InputManager, STICK_RADIUS, STICK_RUN, deadzone } from '@/game/core/input';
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
