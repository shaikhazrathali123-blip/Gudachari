'use client';

import { type KeyboardEvent as ReactKeyboardEvent, type PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { follow, isThere, navigation } from '../core/navigation';
import { readout } from '../core/readout';
import { session } from '../core/session';
import { useGame, useSettings } from '../core/store';
import { LANDMARKS } from '../world/city';
import './map.css';
import { MAP_COLOURS, drawCity, drawMarker, drawPlayer, drawRoute, drawText, drawVehicle } from './mapDraw';
import { type MapLabel, type Size, type View, metres, onLand, panBy, placeLabels, placeName, toScreen, toWorld, wholeCity, zoomAt } from './mapView';
import { usePadNavigation } from './usePadNavigation';

/** Pixels a finger or mouse may slip and still count as a click. */
const SLIP = 8;
/** Pixels from the marker that count as clicking on it. */
const ON_MARKER = 18;
const ZOOM_STEP = 1.5;
const PAN_STEP = 60;
const FONTS: Record<MapLabel['kind'], string> = {
  landmark: '600 12px system-ui, "Segoe UI", sans-serif',
  area: 'italic 13px Georgia, "Times New Roman", serif',
};

const setMarker = (marker: { x: number; z: number } | null) => useGame.getState().set({ marker });

/** The full-screen city map, where the player sets a marker. */
export function MapPanel({ onClose }: { onClose: () => void }) {
  const marker = useGame((s) => s.marker);
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = useRef<Size>({ w: 0, h: 0 });
  const view = useRef<View | null>(null);
  const frame = useRef(0);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  /** Where a press began. Null once it has turned into a drag or a pinch. */
  const press = useRef<{ x: number; y: number } | null>(null);
  const [status, setStatus] = useState('');
  usePadNavigation(onClose);

  const draw = useCallback(() => {
    frame.current = 0;
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    const v = view.current;
    if (!el || !ctx || !v) return;
    const s = size.current;
    const ratio = el.width / s.w;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = MAP_COLOURS.outside;
    ctx.fillRect(0, 0, el.width, el.height);
    const k = v.scale * ratio;
    ctx.setTransform(k, 0, 0, k, el.width / 2 - v.x * k, el.height / 2 - v.z * k);
    drawCity(ctx);
    drawRoute(ctx, navigation.points, 5 / v.scale);

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    for (const l of LANDMARKS) {
      const p = toScreen(v, s, l.x, l.z);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = MAP_COLOURS.dark;
      ctx.stroke();
      ctx.fillStyle = l.light.colour;
      ctx.fill();
    }
    const labels = placeLabels(v, s, (label) => {
      ctx.font = FONTS[label.kind];
      return ctx.measureText(label.text).width;
    });
    for (const { label, x, y } of labels) {
      ctx.font = FONTS[label.kind];
      drawText(ctx, label.text, x, y, label.kind === 'area' ? '#d3dae1' : MAP_COLOURS.ink);
    }
    const { driving, marker: goal } = useGame.getState();
    for (const link of session.vehicles.values()) {
      if (driving && link === session.car) continue;
      const p = toScreen(v, s, link.drawn.x, link.drawn.z);
      drawVehicle(ctx, p.x, p.y);
    }
    if (goal) {
      const p = toScreen(v, s, goal.x, goal.z);
      drawMarker(ctx, p.x, p.y);
    }
    const me = toScreen(v, s, readout.x, readout.z);
    drawPlayer(ctx, me.x, me.y, -readout.yaw);
    // For the keyboard: Enter puts the marker on this cross.
    if (el.matches(':focus-visible')) {
      ctx.beginPath();
      ctx.moveTo(s.w / 2 - 12, s.h / 2);
      ctx.lineTo(s.w / 2 + 12, s.h / 2);
      ctx.moveTo(s.w / 2, s.h / 2 - 12);
      ctx.lineTo(s.w / 2, s.h / 2 + 12);
      ctx.lineWidth = 2;
      ctx.strokeStyle = MAP_COLOURS.ink;
      ctx.stroke();
    }
  }, []);

  /** Draws once in the next frame, however often it is asked. */
  const redraw = useCallback(() => {
    frame.current ||= requestAnimationFrame(draw);
  }, [draw]);

  const look = useCallback(
    (change: (v: View, s: Size) => View) => {
      if (!view.current) return;
      view.current = change(view.current, size.current);
      redraw();
    },
    [redraw],
  );

  useEffect(() => {
    const el = canvas.current!;
    const watch = new ResizeObserver(() => {
      const s = { w: el.clientWidth, h: el.clientHeight };
      if (s.w === 0 || s.h === 0) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(s.w * ratio);
      el.height = Math.round(s.h * ratio);
      const before = view.current;
      const whole = before === null || before.scale <= wholeCity(size.current).scale * 1.01;
      size.current = s;
      view.current = whole ? wholeCity(s) : panBy(before, s, 0, 0);
      // At once, because changing the size wiped the canvas.
      draw();
    });
    watch.observe(el);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const turn = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      look((v, s) => zoomAt(v, s, e.clientX - r.left, e.clientY - r.top, Math.exp(-turn * 0.0015)));
    };
    // React listens for the wheel in a way that cannot stop the page from zooming.
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      watch.disconnect();
      el.removeEventListener('wheel', onWheel);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      el.width = el.height = 0;
    };
  }, [draw, look]);

  // The game leaves the keys alone while a screen is open, so the map key closes the map from here.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.code !== useSettings.getState().bindings.map) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    follow(navigation, marker, readout, performance.now());
    if (!marker) setStatus('Choose a place on the map to set a marker.');
    else if (isThere(navigation, readout)) setStatus(`${placeName(marker.x, marker.z)}: you are already there.`);
    else setStatus(`${placeName(marker.x, marker.z)}: ${metres(navigation.left)} by road.`);
    redraw();
  }, [marker, redraw]);

  const at = (e: PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const choose = (x: number, y: number) => {
    const v = view.current;
    if (!v) return;
    const now = useGame.getState().marker;
    if (now) {
      const p = toScreen(v, size.current, now.x, now.z);
      if (Math.hypot(p.x - x, p.y - y) <= ON_MARKER) return setMarker(null);
    }
    const place = toWorld(v, size.current, x, y);
    setMarker(onLand(place.x, place.z));
  };

  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = at(e);
    fingers.current.set(e.pointerId, p);
    press.current = fingers.current.size === 1 ? p : null;
  };

  const move = (e: PointerEvent) => {
    const before = fingers.current.get(e.pointerId);
    if (!before) return;
    const p = at(e);
    const from = press.current;
    if (from && Math.hypot(p.x - from.x, p.y - from.y) <= SLIP) return;
    press.current = null;
    fingers.current.set(e.pointerId, p);
    let other: { x: number; y: number } | null = null;
    for (const [id, f] of fingers.current) if (id !== e.pointerId) other = f;
    if (!other) return look((v, s) => panBy(v, s, p.x - before.x, p.y - before.y));
    // Two fingers: spread to zoom about the point between them, and move it together.
    const o = other;
    const spread = Math.hypot(p.x - o.x, p.y - o.y) / Math.max(1, Math.hypot(before.x - o.x, before.y - o.y));
    look((v, s) => {
      const moved = panBy(v, s, (p.x - before.x) / 2, (p.y - before.y) / 2);
      return zoomAt(moved, s, (p.x + o.x) / 2, (p.y + o.y) / 2, spread);
    });
  };

  const up = (e: PointerEvent) => {
    if (!fingers.current.delete(e.pointerId)) return;
    const from = press.current;
    press.current = null;
    if (from && e.type === 'pointerup') choose(from.x, from.y);
  };

  const zoom = (factor: number) => look((v, s) => zoomAt(v, s, s.w / 2, s.h / 2, factor));

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const pan = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (pan) look((v, s) => panBy(v, s, pan[0]! * PAN_STEP, pan[1]! * PAN_STEP));
    else if (e.key === '+' || e.key === '=') zoom(ZOOM_STEP);
    else if (e.key === '-') zoom(1 / ZOOM_STEP);
    else if (e.key === 'Enter' || e.key === ' ') {
      if (!e.repeat) choose(size.current.w / 2, size.current.h / 2);
    } else return;
    e.preventDefault();
  };

  return (
    <div className="overlay solid map-screen" role="dialog" aria-modal="true" aria-label="City map">
      <header>
        <h2>Visakhapatnam</h2>
        <button autoFocus onClick={onClose}>
          Close
        </button>
        <p aria-live="polite">{status}</p>
      </header>
      <div className="map-area">
        <canvas
          ref={canvas}
          tabIndex={0}
          role="application"
          aria-label="Map. Arrow keys move it, plus and minus zoom, and Enter sets or clears a marker at the cross in the middle."
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={onKeyDown}
          onFocus={redraw}
          onBlur={redraw}
        />
      </div>
      <aside>
        <div className="row">
          <button aria-label="Zoom in" onClick={() => zoom(ZOOM_STEP)}>
            +
          </button>
          <button aria-label="Zoom out" onClick={() => zoom(1 / ZOOM_STEP)}>
            −
          </button>
          <button onClick={() => look((_, s) => wholeCity(s))}>Whole city</button>
          <button disabled={!marker} onClick={() => setMarker(null)}>
            Clear marker
          </button>
        </div>
        <h3>Landmarks</h3>
        <div className="row">
          {LANDMARKS.map((l) => {
            const chosen = marker?.x === l.x && marker.z === l.z;
            return (
              <button
                key={l.id}
                aria-pressed={chosen}
                onClick={() => {
                  setMarker(chosen ? null : { x: l.x, z: l.z });
                  look((v, s) => panBy({ ...v, x: l.x, z: l.z }, s, 0, 0));
                }}
              >
                {l.name}
              </button>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
