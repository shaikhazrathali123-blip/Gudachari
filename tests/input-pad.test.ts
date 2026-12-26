import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_BINDINGS } from '@/game/core/bindings';
import { InputManager } from '@/game/core/input';

const [B, X, Y, TRIGGER] = [1, 2, 3, 7];
let buttons: { pressed: boolean; value: number }[];
let active: boolean;
let driving: boolean;
let actions: string[];
let input: InputManager;

const set = (button: number, value: number) => (buttons[button] = { pressed: value > 0, value });
/** Runs one frame and returns what it did. */
const frame = () => {
  actions.length = 0;
  input.sample(1 / 60);
  return [...actions];
};

beforeEach(() => {
  buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  active = true;
  driving = false;
  actions = [];
  vi.stubGlobal('navigator', { getGamepads: () => [{ connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons }] });
  input = new InputManager({ bindings: () => DEFAULT_BINDINGS, active: () => active, driving: () => driving, onAction: (a) => actions.push(a) });
  frame();
});
afterEach(() => vi.unstubAllGlobals());

it.each([[B, 'shove'], [Y, 'arrest'], [TRIGGER, 'fire']])('button %i does %s once for each press', (button, action) => {
  set(button, 1);
  expect([frame(), frame()]).toEqual([[action], []]);
  set(button, 0);
  expect(frame()).toEqual([]);
  set(button, 1);
  expect(frame()).toEqual([action]);
});

it('fires past half way, and not again while the trigger trembles there', () => {
  const pull = (value: number) => {
    set(TRIGGER, value);
    return frame();
  };
  expect([0.3, 0.49, 0.55, 0.45, 0.55, 0.1, 0.6].map(pull)).toEqual([[], [], ['fire'], [], [], [], ['fire']]);
});

it.each([B, X, Y, TRIGGER])('ignores button %i in a menu, and while it stays held after', (button) => {
  active = false;
  frame();
  set(button, 1);
  expect(frame()).toEqual([]);
  active = true;
  expect([frame(), frame()]).toEqual([[], []]);
  set(button, 0);
  frame();
  set(button, 1);
  expect(frame()).toHaveLength(1);
});

it('ignores the very press that closes a menu', () => {
  active = false;
  frame();
  set(B, 1);
  active = true;
  expect([frame(), frame()]).toEqual([[], []]);
});

it('ignores a press when a menu opened and closed between two frames', () => {
  input.clear();
  set(B, 1);
  expect([frame(), frame()]).toEqual([[], []]);
});

it('does not fire with a trigger still held when getting out of the car', () => {
  driving = true;
  set(TRIGGER, 0.4);
  expect(frame()).toEqual([]);
  expect(input.car.throttle).toBeCloseTo(0.4);
  driving = false;
  set(TRIGGER, 0.9);
  expect([frame(), frame()]).toEqual([[], []]);
  set(TRIGGER, 0);
  frame();
  set(TRIGGER, 1);
  expect(frame()).toEqual(['fire']);
});
