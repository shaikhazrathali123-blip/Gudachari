'use client';

import { useEffect, useRef } from 'react';

const A = 0;
const B = 1;
const UP = 12;
const DOWN = 13;
const LEFT = 14;
const RIGHT = 15;

/** Lets a gamepad move between the buttons of an open screen: D-pad moves, A selects, B goes back. */
export function usePadNavigation(onBack?: () => void): void {
  const back = useRef(onBack);
  useEffect(() => {
    back.current = onBack;
  });
  useEffect(() => {
    let id = 0;
    // Buttons already down when the screen opens do not count as new presses.
    let held: Set<number> | null = null;
    const poll = () => {
      id = requestAnimationFrame(poll);
      const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
      if (!pad) return;
      const down = new Set([A, B, UP, DOWN, LEFT, RIGHT].filter((b) => pad.buttons[b]?.pressed));
      const before = held ?? down;
      const pressed = (b: number) => down.has(b) && !before.has(b);
      held = down;
      if (pressed(B)) return back.current?.();
      const active = document.activeElement as HTMLElement | null;
      if (pressed(A)) return active?.click();
      const step = pressed(DOWN) || pressed(RIGHT) ? 1 : pressed(UP) || pressed(LEFT) ? -1 : 0;
      if (step === 0) return;
      const items = [...document.querySelectorAll<HTMLElement>('.overlay :is(button:enabled, a, input)')];
      const at = active ? items.indexOf(active) : -1;
      items[(at + step + items.length) % items.length]?.focus();
    };
    id = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(id);
  }, []);
}
