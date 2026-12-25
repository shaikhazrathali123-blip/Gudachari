'use client';

import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { life } from '../ai/life';
import type { InputManager } from '../core/input';
import { STICK_RADIUS, STICK_RUN } from '../core/input';
import { unlockSound } from '../core/sound';
import { useGame } from '../core/store';
import { useTargetLabel } from './useTargetLabel';

/** The left part of the screen walks. The rest turns the camera. */
const STICK_SIDE = 0.45;

interface Props {
  input: InputManager;
  onInteract: () => void;
  onBoard: () => void;
  onMap: () => void;
  onPause: () => void;
}

/** On-screen controls. Shown only while the player is in control, so closing them lets go of everything. */
export function TouchControls({ input, onInteract, onBoard, onMap, onPause }: Props) {
  const target = useTargetLabel();
  const driving = useGame((s) => s.driving);
  const city = useGame((s) => s.level === 'city');
  const [focusing, setFocusing] = useState(false);
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const look = useRef<{ id: number; x: number; y: number } | null>(null);

  // Getting in or out of the car swaps the buttons, so let go of the old ones.
  useEffect(
    () => () => {
      input.releaseTouch();
      setFocusing(false);
    },
    [input, driving],
  );

  const showStick = (dx: number, dy: number, running: boolean) => {
    const reach = Math.min(1, (STICK_RADIUS * STICK_RUN) / (Math.hypot(dx, dy) || 1));
    knob.current!.style.transform = `translate(${dx * reach}px, ${dy * reach}px)`;
    base.current!.classList.toggle('running', running);
  };

  const down = (e: PointerEvent) => {
    const start = { id: e.pointerId, x: e.clientX, y: e.clientY };
    if (e.clientX < window.innerWidth * STICK_SIDE) {
      if (stick.current) return;
      stick.current = start;
      // The stick appears under the thumb, wherever it lands.
      base.current!.style.left = `${start.x}px`;
      base.current!.style.top = `${start.y}px`;
      base.current!.classList.add('held');
    } else {
      look.current ??= start;
    }
  };

  const move = (e: PointerEvent) => {
    const s = stick.current;
    const l = look.current;
    if (s?.id === e.pointerId) {
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      showStick(dx, dy, input.touchStick(dx, dy));
    } else if (l?.id === e.pointerId) {
      input.touchLook(e.clientX - l.x, e.clientY - l.y);
      l.x = e.clientX;
      l.y = e.clientY;
    }
  };

  const up = (e: PointerEvent) => {
    if (stick.current?.id === e.pointerId) {
      stick.current = null;
      input.touchStick(0, 0);
      showStick(0, 0, false);
      base.current!.classList.remove('held');
      base.current!.style.left = base.current!.style.top = '';
    } else if (look.current?.id === e.pointerId) {
      look.current = null;
    }
  };

  return (
    <div className="touch-controls">
      <div className="touch-zone" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="stick" ref={base}>
          <div className="knob" ref={knob} />
        </div>
      </div>
      <div className="touch-top">
        {city ? <TouchButton onPress={onMap}>Map</TouchButton> : <TouchButton onPress={onBoard}>Board</TouchButton>}
        <TouchButton onPress={onPause}>Pause</TouchButton>
      </div>
      <div className="touch-actions">
        {target && (
          <TouchButton className="primary" onPress={onInteract}>
            {target}
          </TouchButton>
        )}
        {city && !driving && (
          <div className="row">
            <TouchButton onPress={() => life.act?.('shove')}>Shove</TouchButton>
            <TouchButton onPress={() => life.act?.('arrest')}>Arrest</TouchButton>
            <TouchButton onPress={() => life.act?.('fire')}>Fire</TouchButton>
          </div>
        )}
        {driving ? (
          <div className="row pedals">
            <Pedal onHold={(down) => input.touchPedal(down ? -1 : 0)}>Brake</Pedal>
            <Pedal onHold={(down) => input.touchPedal(down ? 1 : 0)}>Go</Pedal>
          </div>
        ) : (
        <div className="row">
          <TouchButton className="round" onPress={() => input.pressCrouch()}>
            Crouch
          </TouchButton>
          <TouchButton
            className="round"
            pressed={focusing}
            onPress={() => {
              unlockSound();
              input.touchFocus(!focusing);
              setFocusing(!focusing);
            }}
          >
            Focus
          </TouchButton>
        </div>
        )}
      </div>
    </div>
  );
}

/** Works for as long as a finger stays on it. */
function Pedal({ onHold, children }: { onHold: (down: boolean) => void; children: ReactNode }) {
  const [held, setHeld] = useState(false);
  const hold = (down: boolean) => {
    setHeld(down);
    onHold(down);
  };
  return (
    <button
      className="round"
      aria-pressed={held}
      onPointerDown={(e) => {
        // Keeps the pedal down if the thumb slides off a little.
        e.currentTarget.setPointerCapture(e.pointerId);
        hold(true);
      }}
      onPointerUp={() => hold(false)}
      onPointerCancel={() => hold(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

/**
 * Browsers send no click for a tap made while another finger is down, so this acts when the finger lifts.
 * Cancelling that event also stops a late click from landing on the screen that just opened.
 */
function TouchButton(props: { onPress: () => void; className?: string; pressed?: boolean; children: ReactNode }) {
  return (
    <button
      className={props.className}
      aria-pressed={props.pressed}
      onTouchEnd={(e) => {
        e.preventDefault();
        props.onPress();
      }}
      onClick={props.onPress}
    >
      {props.children}
    </button>
  );
}
