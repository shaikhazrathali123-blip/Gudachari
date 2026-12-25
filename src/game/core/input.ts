import type { CarInput } from '../vehicles/carSim';
import type { Action, Bindings } from './bindings';

/** What the player wants this frame, whichever device it came from. */
export interface InputFrame {
  /** Right is positive, forward is positive. Length is never above 1. */
  moveX: number;
  moveY: number;
  /** Camera turn this frame in radians, before sensitivity. */
  lookX: number;
  lookY: number;
  sprint: boolean;
  focus: boolean;
  /** True for one frame when crouch is pressed. */
  crouchPressed: boolean;
}

const MOUSE_RADIANS_PER_PIXEL = 0.0022;
const STICK_RADIANS_PER_SECOND = 2.8;
const DEADZONE = 0.15;

/** Thumb travel in pixels for full walking speed. Pushing this many times further runs. */
export const STICK_RADIUS = 48;
export const STICK_RUN = 1.5;
const TOUCH_RADIANS_PER_PIXEL = 0.005;

// Standard gamepad layout.
const PAD_A = 0;
const PAD_B = 1;
const PAD_X = 2;
const PAD_LEFT_BUMPER = 4;
const PAD_LEFT_TRIGGER = 6;
const PAD_RIGHT_TRIGGER = 7;
const PAD_VIEW = 8;
const PAD_START = 9;
const PAD_RIGHT_STICK = 11;
const PAD_UP = 12;

/** Removes stick drift, then rescales so movement still starts from zero. */
export function deadzone(x: number, y: number): { x: number; y: number } {
  const length = Math.hypot(x, y);
  if (length < DEADZONE) return { x: 0, y: 0 };
  const scale = Math.min(1, (length - DEADZONE) / (1 - DEADZONE)) / length;
  return { x: x * scale, y: y * scale };
}

export class InputManager {
  readonly frame: InputFrame = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, sprint: false, focus: false, crouchPressed: false };

  /** The same controls, read as driving. */
  readonly car: CarInput = { throttle: 0, steer: 0, handbrake: false };

  private readonly held = new Set<string>();
  private mouseX = 0;
  private mouseY = 0;
  private crouchQueued = false;
  private dragging = false;
  private padCrouch = false;
  private readonly padHeld = new Set<number>();
  private readonly touch = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, sprint: false, focus: false, pedal: 0 };

  constructor(
    private readonly options: {
      bindings: () => Bindings;
      /** False while a menu is open, so its keys and clicks are left alone. */
      active: () => boolean;
      onAction: (action: Extract<Action, 'pause' | 'debug' | 'interact' | 'board' | 'map' | 'shove' | 'arrest' | 'fire'>) => void;
    },
  ) {}

  attach(surface: HTMLElement): () => void {
    const abort = new AbortController();
    const { signal } = abort;
    window.addEventListener('keydown', this.onKeyDown, { signal });
    window.addEventListener('keyup', (e) => this.held.delete(e.code), { signal });
    window.addEventListener('blur', () => this.clear(), { signal });
    surface.addEventListener('mousedown', () => (this.dragging = true), { signal });
    window.addEventListener('mouseup', () => (this.dragging = false), { signal });
    window.addEventListener(
      'mousemove',
      (e) => {
        // Dragging also turns the camera, for browsers that refuse to capture the mouse.
        if (!this.options.active() || !(document.pointerLockElement === surface || this.dragging)) return;
        this.mouseX += e.movementX;
        this.mouseY += e.movementY;
      },
      { signal },
    );
    return () => {
      abort.abort();
      this.clear();
    };
  }

  clear(): void {
    this.held.clear();
    this.mouseX = this.mouseY = 0;
    this.crouchQueued = this.dragging = false;
  }

  /** Thumb offset from where it landed, in pixels. Returns true when it is far enough out to run. */
  touchStick(dx: number, dy: number): boolean {
    const t = this.touch;
    const { x, y } = deadzone(dx / STICK_RADIUS, dy / STICK_RADIUS);
    t.moveX = x;
    t.moveY = -y;
    t.sprint = Math.hypot(dx, dy) >= STICK_RADIUS * STICK_RUN;
    return t.sprint;
  }

  touchLook(dx: number, dy: number): void {
    this.touch.lookX += dx * TOUCH_RADIANS_PER_PIXEL;
    this.touch.lookY += dy * TOUCH_RADIANS_PER_PIXEL;
  }

  touchFocus(on: boolean): void {
    this.touch.focus = on;
  }

  /** 1 accelerates, -1 brakes and reverses, 0 lets go. */
  touchPedal(pedal: number): void {
    this.touch.pedal = pedal;
  }

  pressCrouch(): void {
    this.crouchQueued = true;
  }

  releaseTouch(): void {
    this.touchStick(0, 0);
    this.touch.lookX = this.touch.lookY = 0;
    this.touch.focus = false;
    this.touch.pedal = 0;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const keys = this.options.bindings();
    if (e.code === keys.debug) {
      e.preventDefault();
      if (!e.repeat) this.options.onAction('debug');
      return;
    }
    if (e.code === keys.pause) {
      if (!e.repeat) this.options.onAction('pause');
      return;
    }
    if (!this.options.active()) return;
    if (Object.values(keys).includes(e.code)) e.preventDefault();
    for (const action of ['interact', 'board', 'map', 'shove', 'arrest', 'fire'] as const) {
      if (e.code !== keys[action]) continue;
      if (!e.repeat) this.options.onAction(action);
      return;
    }
    if (e.code === keys.crouch && !e.repeat) this.crouchQueued = true;
    this.held.add(e.code);
  };

  /** Call once per frame. Reuses `frame`, so it creates no garbage of its own. */
  sample(dt: number): InputFrame {
    const keys = this.options.bindings();
    const f = this.frame;
    f.moveX = Number(this.held.has(keys.right)) - Number(this.held.has(keys.left));
    f.moveY = Number(this.held.has(keys.forward)) - Number(this.held.has(keys.back));
    f.lookX = this.mouseX * MOUSE_RADIANS_PER_PIXEL;
    f.lookY = this.mouseY * MOUSE_RADIANS_PER_PIXEL;
    f.sprint = this.held.has(keys.sprint);
    f.focus = this.held.has(keys.focus);
    f.crouchPressed = this.crouchQueued;
    this.mouseX = this.mouseY = 0;
    this.crouchQueued = false;
    const t = this.touch;
    const car = this.car;
    car.throttle = f.moveY + t.pedal;
    car.steer = f.moveX + t.moveX;
    car.handbrake = this.held.has(keys.handbrake);
    f.moveX += t.moveX;
    f.moveY += t.moveY;
    f.lookX += t.lookX;
    f.lookY += t.lookY;
    f.sprint ||= t.sprint;
    f.focus ||= t.focus;
    t.lookX = t.lookY = 0;
    this.samplePad(dt);
    car.throttle = Math.min(1, Math.max(-1, car.throttle));
    car.steer = Math.min(1, Math.max(-1, car.steer));

    const length = Math.hypot(f.moveX, f.moveY);
    if (length > 1) {
      f.moveX /= length;
      f.moveY /= length;
    }
    return f;
  }

  private samplePad(dt: number): void {
    let pad: Gamepad | null = null;
    for (const candidate of navigator.getGamepads?.() ?? []) {
      if (candidate?.connected && candidate.mapping === 'standard') {
        pad = candidate;
        break;
      }
    }
    if (!pad) return;
    const f = this.frame;
    const move = deadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
    const look = deadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
    this.car.steer += move.x;
    this.car.throttle += (pad.buttons[PAD_RIGHT_TRIGGER]?.value ?? 0) - (pad.buttons[PAD_LEFT_TRIGGER]?.value ?? 0);
    this.car.handbrake ||= pad.buttons[PAD_B]?.pressed ?? false;
    f.moveX += move.x;
    f.moveY -= move.y;
    f.lookX += look.x * STICK_RADIANS_PER_SECOND * dt;
    f.lookY += look.y * STICK_RADIANS_PER_SECOND * dt;
    f.sprint ||= pad.buttons[PAD_A]?.pressed ?? false;
    f.focus ||= pad.buttons[PAD_LEFT_BUMPER]?.pressed ?? false;

    const crouch = pad.buttons[PAD_RIGHT_STICK]?.pressed ?? false;
    if (crouch && !this.padCrouch) f.crouchPressed = true;
    this.padCrouch = crouch;

    if (this.pressed(pad, PAD_START)) this.options.onAction('pause');
    const interact = this.pressed(pad, PAD_X);
    const board = this.pressed(pad, PAD_VIEW);
    const map = this.pressed(pad, PAD_UP);
    if (!this.options.active()) return;
    if (interact) this.options.onAction('interact');
    else if (board) this.options.onAction('board');
    else if (map) this.options.onAction('map');
  }

  /** True only in the frame the button goes down. */
  private pressed(pad: Gamepad, button: number): boolean {
    const down = pad.buttons[button]?.pressed ?? false;
    const before = this.padHeld.has(button);
    if (down) this.padHeld.add(button);
    else this.padHeld.delete(button);
    return down && !before;
  }
}
