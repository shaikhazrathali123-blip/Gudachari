import { useEffect, useRef } from 'react';
import { deadzone } from '../core/input';

/** One press of an arrow key moves as far as this many pixels of dragging, and the right stick this many in a second. */
const KEY_PIXELS = 28;
const STICK_PIXELS = 330;
const ZOOM_PER_PIXEL = 0.006;
const KEY_ZOOM = 0.12;

/** Distance between the first two fingers. */
function spread(fingers: Map<number, { x: number; y: number }>): number {
  const [a, b] = [...fingers.values()];
  return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
}

/**
 * Something held in the hands. One finger, the mouse, the arrow keys or the right stick move it, in pixels.
 * Two fingers, the wheel, plus and minus bring it closer. Put the result on the element that is dragged.
 */
export function useHandle(onMove: (dx: number, dy: number) => void, onZoom: (amount: number) => void) {
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const act = useRef({ onMove, onZoom });
  useEffect(() => {
    act.current = { onMove, onZoom };
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { onMove: move, onZoom: zoom } = act.current;
      if (e.code === 'ArrowLeft') move(-KEY_PIXELS, 0);
      else if (e.code === 'ArrowRight') move(KEY_PIXELS, 0);
      else if (e.code === 'ArrowUp') move(0, -KEY_PIXELS);
      else if (e.code === 'ArrowDown') move(0, KEY_PIXELS);
      else if (e.key === '+' || e.key === '=') zoom(KEY_ZOOM);
      else if (e.key === '-') zoom(-KEY_ZOOM);
      else return;
      e.preventDefault();
    };
    let id = 0;
    let last = performance.now();
    const poll = (now: number) => {
      id = requestAnimationFrame(poll);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
      if (!pad) return;
      const stick = deadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
      if (stick.x || stick.y) act.current.onMove(stick.x * STICK_PIXELS * dt, stick.y * STICK_PIXELS * dt);
    };
    window.addEventListener('keydown', onKey);
    id = requestAnimationFrame(poll);
    return () => {
      window.removeEventListener('keydown', onKey);
      cancelAnimationFrame(id);
    };
  }, []);

  return {
    onPointerDown(e: React.PointerEvent<Element>) {
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      // Touches already stay with the element they started on.
      if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: React.PointerEvent<Element>) {
      const down = fingers.current;
      const finger = down.get(e.pointerId);
      if (!finger) return;
      const gap = spread(down);
      const dx = e.clientX - finger.x;
      const dy = e.clientY - finger.y;
      finger.x = e.clientX;
      finger.y = e.clientY;
      if (down.size === 1) onMove(dx, dy);
      else onZoom((spread(down) - gap) * ZOOM_PER_PIXEL);
    },
    onPointerUp: (e: React.PointerEvent<Element>) => void fingers.current.delete(e.pointerId),
    onPointerCancel: (e: React.PointerEvent<Element>) => void fingers.current.delete(e.pointerId),
    onWheel: (e: React.WheelEvent<Element>) => onZoom(-e.deltaY * 0.001),
  };
}
