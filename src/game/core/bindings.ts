import { z } from 'zod';

/** Every action the keyboard can trigger. Later phases add to the list. */
export const ACTIONS = [
  'forward', 'back', 'left', 'right', 'sprint', 'auto', 'handbrake', 'crouch', 'interact', 'focus', 'board', 'map', 'shove', 'arrest', 'fire', 'pause', 'debug',
] as const;
export type Action = (typeof ACTIONS)[number];

export const ACTION_LABELS: Record<Action, string> = {
  forward: 'Forward, or accelerate',
  back: 'Back, or brake',
  left: 'Left',
  right: 'Right',
  sprint: 'Sprint (hold)',
  auto: 'Auto walk, run, off',
  handbrake: 'Handbrake (hold)',
  crouch: 'Crouch (on/off)',
  interact: 'Interact',
  focus: 'Focus (hold)',
  board: 'Evidence board',
  map: 'City map',
  shove: 'Shove',
  arrest: 'Arrest',
  fire: 'Fire pistol',
  pause: 'Pause',
  debug: 'Debug panel',
};

export type Bindings = Record<Action, string>;

/** Values are KeyboardEvent.code, so keys stay in place on non-QWERTY layouts. */
export const DEFAULT_BINDINGS: Bindings = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sprint: 'ShiftLeft',
  auto: 'KeyT',
  handbrake: 'Space',
  crouch: 'KeyC',
  interact: 'KeyE',
  focus: 'KeyQ',
  board: 'Tab',
  map: 'KeyM',
  shove: 'KeyF',
  arrest: 'KeyG',
  fire: 'KeyR',
  pause: 'Escape',
  debug: 'F3',
};

/** Pause stays on Escape, because browsers always use Escape to release the mouse. */
export const REBINDABLE = ACTIONS.filter((a) => a !== 'pause');

export const bindingsSchema = z.record(z.enum(ACTIONS), z.string().min(1));

/** Fills in actions added since the keys were saved, without taking a key the player already uses. */
export function completeBindings(saved: Partial<Bindings>): Bindings {
  const next: Bindings = { ...DEFAULT_BINDINGS, ...saved };
  const spare = ['KeyT', 'KeyB', 'KeyV', 'KeyX', 'KeyZ', 'KeyH', 'KeyJ', 'KeyK', 'KeyF', 'KeyG', 'KeyR'];
  for (const action of ACTIONS) {
    if (saved[action]) continue;
    const taken = () => ACTIONS.some((a) => a !== action && next[a] === next[action]);
    while (taken() && spare.length > 0) next[action] = spare.shift()!;
  }
  return next;
}

/** Gives `action` the key `key`. If another action already had it, the two swap, so none is left without a key. */
export function rebind(bindings: Bindings, action: Action, key: string): Bindings {
  if (key === bindings.pause || action === 'pause') return bindings;
  const next = { ...bindings, [action]: key };
  const other = ACTIONS.find((a) => a !== action && bindings[a] === key);
  if (other) next[other] = bindings[action];
  return next;
}

export function keyLabel(key: string): string {
  return key
    .replace(/^Key|^Digit/, '')
    .replace(/^(Shift|Control|Alt|Meta)(Left|Right)$/, '$2 $1')
    .replace(/^Arrow(.+)$/, '$1 arrow');
}
