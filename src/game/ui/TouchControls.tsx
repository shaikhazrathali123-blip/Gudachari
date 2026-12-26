'use client';

import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { life } from '../ai/life';
import type { InputManager } from '../core/input';
import { LOCK_UP, STICK_RADIUS, STICK_RUN, followThumb, steerCurve } from '../core/input';
import { unlockSound } from '../core/sound';
import { useGame, useSettings } from '../core/store';
import { Icon, type IconName } from './TouchIcons';
import './touch.css';
import { useTargetLabel } from './useTargetLabel';

/** The left part of the screen walks. The rest turns the camera. */
const STICK_SIDE = 0.42;
/** The lock is this many pixels wide to each side. */
const LOCK_WIDE = 48;
const AUTO_LABEL = { off: 'Auto', walk: 'Walking', run: 'Running' } as const;

/** A short buzz, so a press is felt without looking at the thumb. */
function buzz(): void {
  if (useSettings.getState().vibration) navigator.vibrate?.(12);
}

/** Where a finger that turns the camera was last seen, and when. */
interface Finger {
  id: number;
  x: number;
  y: number;
  at: number;
}
const finger = (e: PointerEvent): Finger => ({ id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp });

function turnCamera(input: InputManager, last: Finger, e: PointerEvent): void {
  input.touchLook(e.clientX - last.x, e.clientY - last.y, e.timeStamp - last.at);
  Object.assign(last, finger(e));
}

interface Props {
  input: InputManager;
  onInteract: () => void;
  onBoard: () => void;
  onMap: () => void;
  onPause: () => void;
}

/**
 * On-screen controls, laid out for two thumbs on a phone held sideways: the stick on the left, one big button with
 * the others around it on the right. Shown only while the player is in control, so closing them lets go of everything.
 */
export function TouchControls({ input, onInteract, onBoard, onMap, onPause }: Props) {
  const target = useTargetLabel();
  const driving = useGame((s) => s.driving);
  const auto = useGame((s) => s.auto);
  const city = useGame((s) => s.level === 'city');
  const [focusing, setFocusing] = useState(false);
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const stick = useRef<{ id: number; x: number; y: number; lock: boolean } | null>(null);
  const look = useRef<Finger | null>(null);

  // Getting in or out of the car swaps the buttons, so let go of the old ones.
  useEffect(
    () => () => {
      input.releaseTouch();
      stick.current = null;
      setFocusing(false);
    },
    [input, driving],
  );

  const showStick = (dx: number, dy: number, running: boolean, locked = false) => {
    const reach = Math.min(1, (STICK_RADIUS * STICK_RUN) / (Math.hypot(dx, dy) || 1));
    knob.current!.style.transform = `translate(${dx * reach}px, ${dy * reach}px)`;
    base.current!.classList.toggle('running', running);
    base.current!.classList.toggle('locked', locked);
  };

  const placeStick = (at: { x: number; y: number }) => {
    base.current!.style.left = `${at.x}px`;
    base.current!.style.top = `${at.y}px`;
  };

  const down = (e: PointerEvent) => {
    const start = finger(e);
    if (!driving && e.clientX < window.innerWidth * STICK_SIDE) {
      if (stick.current) return;
      input.stopAuto();
      stick.current = { ...start, lock: false };
      input.touchStick(0, 0);
      showStick(0, 0, false);
      // The stick appears under the thumb, wherever it lands.
      placeStick(start);
      base.current!.classList.add('held');
    } else {
      look.current ??= start;
    }
  };

  const move = (e: PointerEvent) => {
    const s = stick.current;
    const l = look.current;
    if (s?.id === e.pointerId) {
      followThumb(s, e.clientX, e.clientY);
      placeStick(s);
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      const lock = dy < -LOCK_UP && Math.abs(dx) < LOCK_WIDE;
      if (lock && !s.lock) buzz();
      s.lock = lock;
      showStick(dx, dy, input.touchStick(dx, dy), s.lock);
    } else if (l?.id === e.pointerId) {
      turnCamera(input, l, e);
    }
  };

  const up = (e: PointerEvent) => {
    const s = stick.current;
    if (s?.id === e.pointerId) {
      stick.current = null;
      const dy = s.lock ? -STICK_RADIUS * STICK_RUN : 0;
      input.touchStick(0, dy);
      showStick(0, dy, s.lock, s.lock);
      base.current!.classList.remove('held');
      base.current!.style.left = base.current!.style.top = '';
    } else if (look.current?.id === e.pointerId) {
      look.current = null;
    }
  };

  const focusButton = (place: string) => (
    <Pad
      input={input}
      place={place}
      icon="focus"
      label="Focus"
      pressed={focusing}
      onPress={() => {
        unlockSound();
        input.touchFocus(!focusing);
        setFocusing(!focusing);
      }}
    />
  );

  return (
    <div className={city ? 'touch-controls city' : 'touch-controls'}>
      <div className="touch-zone" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {!driving && (
          <div className="stick" ref={base}>
            <span className="lock">
              <Icon name="lock" />
            </span>
            <div className="knob" ref={knob} />
          </div>
        )}
      </div>
      <div className="touch-top">
        {city ? <Tap icon="map" label="Map" onPress={onMap} /> : <Tap icon="board" label="Board" onPress={onBoard} />}
        <Tap icon="pause" label="Pause" onPress={onPause} />
      </div>
      {target && (
        <Tap className="use" icon={driving ? 'exit' : 'hand'} label={target} onPress={onInteract}>
          {target}
        </Tap>
      )}
      {driving ? (
        <>
          <Steering onSteer={(steer) => input.touchSteer(steer)} />
          <div className="pads">
            <Pedals onPedal={(pedal) => input.touchPedal(pedal)} />
            <Hold place="handbrake" icon="handbrake" label="Handbrake" onHold={(on) => input.touchHandbrake(on)} />
          </div>
        </>
      ) : (
        <>
          <Pad input={input} place="auto" icon="walk" label={AUTO_LABEL[auto]} pressed={auto !== 'off'} onPress={() => input.pressAuto()} />
          <div className="pads">
            {city ? <Pad input={input} place="main" icon="fire" label="Fire" onPress={() => life.act?.('fire')} /> : focusButton('main')}
            {city && focusButton('upper')}
            <Pad input={input} place="corner" icon="crouch" label="Crouch" onPress={() => input.pressCrouch()} />
            {city && <Pad input={input} place="inner" icon="shove" label="Shove" onPress={() => life.act?.('shove')} />}
            {city && <Pad input={input} place="top" icon="arrest" label="Arrest" onPress={() => life.act?.('arrest')} />}
          </div>
        </>
      )}
    </div>
  );
}

const noMenu = (e: { preventDefault: () => void }) => e.preventDefault();

interface ButtonProps {
  icon: IconName;
  label: string;
}

/** Acts the moment a finger lands. Dragging on from there turns the camera, so one thumb can press and aim. */
function Pad({ input, place, icon, label, pressed, onPress }: ButtonProps & { input: InputManager; place: string; pressed?: boolean; onPress: () => void }) {
  const last = useRef<Finger | null>(null);
  const end = () => {
    last.current = null;
  };
  return (
    <button
      className={`pad ${place}`}
      aria-label={label}
      aria-pressed={pressed}
      onPointerDown={(e) => {
        if (last.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        last.current = finger(e);
        buzz();
        onPress();
      }}
      onPointerMove={(e) => {
        if (last.current?.id === e.pointerId) turnCamera(input, last.current, e);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      // Screen readers and keyboards send a click without a pointer.
      onClick={(e) => e.detail === 0 && onPress()}
      onContextMenu={noMenu}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
}

/** Works for as long as a finger stays on it. */
function Hold({ place, icon, label, onHold }: ButtonProps & { place: string; onHold: (on: boolean) => void }) {
  const [held, setHeld] = useState(false);
  const hold = (on: boolean) => {
    setHeld(on);
    onHold(on);
  };
  return (
    <button
      className={`pad ${place}`}
      aria-label={label}
      aria-pressed={held}
      onPointerDown={(e) => {
        // Keeps the pedal down if the thumb slides off a little.
        e.currentTarget.setPointerCapture(e.pointerId);
        buzz();
        hold(true);
      }}
      onPointerUp={() => hold(false)}
      onPointerCancel={() => hold(false)}
      onContextMenu={noMenu}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
}

const PEDALS = [
  { pedal: 1, place: 'go', icon: 'up', label: 'Go' },
  { pedal: -1, place: 'brake', icon: 'down', label: 'Brake' },
] as const;

/** Go and Brake. The thumb can slide from one to the other, and a pedal stays down if the thumb slips off its edge. */
function Pedals({ onPedal }: { onPedal: (pedal: number) => void }) {
  const [pressed, setPressed] = useState(0);
  const buttons = useRef(new Map<number, HTMLButtonElement>());
  /** The pedal under each finger. The newest finger is last, and wins. */
  const fingers = useRef(new Map<number, number>());
  const update = () => {
    const pedal = [...fingers.current.values()].at(-1) ?? 0;
    if (pedal === pressed) return;
    if (pedal) buzz();
    setPressed(pedal);
    onPedal(pedal);
  };
  const end = (e: PointerEvent) => {
    fingers.current.delete(e.pointerId);
    update();
  };
  return PEDALS.map(({ pedal, place, icon, label }) => (
    <button
      key={place}
      ref={(button) => {
        if (button) buttons.current.set(pedal, button);
      }}
      className={`pad ${place}`}
      aria-label={label}
      aria-pressed={pressed === pedal}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        fingers.current.set(e.pointerId, pedal);
        update();
      }}
      onPointerMove={(e) => {
        const now = fingers.current.get(e.pointerId);
        if (!now) return;
        const r = buttons.current.get(-now)!.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
        fingers.current.set(e.pointerId, -now);
        update();
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onContextMenu={noMenu}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  ));
}

/** A bar to slide the thumb along. Further from the middle turns the wheels further. */
function Steering({ onSteer }: { onSteer: (steer: number) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const thumb = useRef<number | null>(null);
  const follow = (e: PointerEvent) => {
    const r = bar.current!.getBoundingClientRect();
    const at = Math.min(1, Math.max(-1, (e.clientX - r.left - r.width / 2) / (r.width / 2)));
    // The knob is a third of the bar, so its middle can move a third of the bar to each side.
    knob.current!.style.transform = `translateX(${Math.min(1, Math.max(-1, at * 1.5)) * 100}%)`;
    onSteer(steerCurve(at));
  };
  const end = (e: PointerEvent) => {
    if (thumb.current !== e.pointerId) return;
    thumb.current = null;
    bar.current!.classList.remove('held');
    knob.current!.style.transform = '';
    onSteer(0);
  };
  return (
    <div
      ref={bar}
      className="steering"
      role="group"
      aria-label="Steer"
      onPointerDown={(e) => {
        if (thumb.current !== null) return;
        thumb.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        bar.current!.classList.add('held');
        buzz();
        follow(e);
      }}
      onPointerMove={(e) => thumb.current === e.pointerId && follow(e)}
      onPointerUp={end}
      onPointerCancel={end}
      onContextMenu={noMenu}
    >
      <Icon name="left" />
      <Icon name="right" />
      <span className="grip" ref={knob} />
    </div>
  );
}

/**
 * For buttons that open a screen. Browsers send no click for a tap made while another finger is down, so this acts when
 * the finger lifts. Cancelling that event also stops a late click from landing on the screen that just opened.
 */
function Tap({ icon, label, className = 'pad small', onPress, children }: ButtonProps & { className?: string; onPress: () => void; children?: ReactNode }) {
  return (
    <button
      className={className}
      aria-label={label}
      onTouchEnd={(e) => {
        e.preventDefault();
        onPress();
      }}
      onClick={onPress}
      onContextMenu={noMenu}
    >
      <Icon name={icon} />
      {children}
    </button>
  );
}
