'use client';

import { useEffect, useRef, useState } from 'react';
import type { Clue } from '@/content/schema';
import { latch, tick } from '../core/sound';
import { useCase } from '../missions/caseStore';
import { SceneHelp } from './Help';
import { useHandle } from './useHandle';
import { usePadNavigation } from './usePadNavigation';
import { useSay } from './useSay';

/** Minutes after midnight. The killer set it to 00:32. It stopped at 23:18. */
export const SET = 32;
export const STOPPED = -42;
const LIMITS = [-150, 90] as const;
/** Minutes that count as close enough. */
const CLOSE = 1.6;
const MINUTES_PER_PIXEL = 0.12;

/** The new time, pulled to the right one when it is close. */
export function turnTo(minutes: number): number {
  if (Math.abs(minutes - STOPPED) <= CLOSE) return STOPPED;
  return Math.min(LIMITS[1], Math.max(LIMITS[0], minutes));
}

/** As the small window on the dial shows it. */
export function clock(minutes: number): string {
  const m = (Math.round(minutes) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

const hourTurn = (minutes: number) => (minutes / 720) * 360;
const minuteTurn = (minutes: number) => (minutes / 60) * 360;

/** Specks of silt, always in the same places. */
const SILT = (() => {
  let s = 7;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 420 }, () => {
    const [a, r] = [random() * Math.PI * 2, 78 * Math.sqrt(random())];
    return { x: Math.sin(a) * r, y: Math.cos(a) * r, size: 0.5 + random() * 1.1, dark: 0.15 + random() * 0.35 };
  });
})();

function Hands({ minutes, className }: { minutes: number; className: string }) {
  return (
    <g className={className}>
      <path d="M-3.6 10 L-3 -44 L0 -49 L3 -44 L3.6 10 Z" transform={`rotate(${hourTurn(minutes)})`} />
      <path d="M-2.6 14 L-2 -66 L0 -72 L2 -66 L2.6 14 Z" transform={`rotate(${minuteTurn(minutes)})`} />
    </g>
  );
}

/** The dry watch. Its hands can be turned until they cover the shadow they left in the silt. */
export function WatchPanel({ clue, onClose }: { clue: Clue; onClose: () => void }) {
  const dispatch = useCase((s) => s.dispatch);
  const { say, lang } = useSay();
  const solved = useCase((s) => s.state.details.includes(clue.id));
  const [turned, setTurned] = useState(solved ? STOPPED : SET);
  const minutes = solved ? STOPPED : turned;
  const dial = useRef<SVGSVGElement>(null);
  /** The angle of the pointer when it last moved. */
  const grip = useRef<number | null>(null);
  usePadNavigation(onClose);

  const turn = (by: number) => {
    if (!solved) setTurned((m) => (m === STOPPED ? m : turnTo(m + by)));
  };
  const { onPointerDown: _d, onPointerMove: _m, onPointerUp: _u, onPointerCancel: _c, ...handle } = useHandle(
    (dx) => turn(dx * MINUTES_PER_PIXEL),
    (amount) => turn(amount * 20),
  );

  const five = Math.floor(minutes / 5);
  const heard = useRef(five);
  useEffect(() => {
    if (heard.current !== five) tick();
    heard.current = five;
  }, [five]);
  useEffect(() => {
    if (turned !== STOPPED || solved) return;
    latch();
    dispatch({ type: 'detail', clue: clue.id });
  }, [turned, solved, clue.id, dispatch]);

  const angle = (e: React.PointerEvent) => {
    const r = dial.current!.getBoundingClientRect();
    return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2);
  };
  return (
    <div className="overlay inspect" role="dialog" aria-modal="true" aria-label={clue.name}>
      <div
        className="stage watch"
        {...handle}
        onPointerDown={(e) => {
          grip.current = angle(e);
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (grip.current === null) return;
          const now = angle(e);
          const by = now - grip.current;
          grip.current = now;
          turn((Math.atan2(Math.sin(by), Math.cos(by)) / (Math.PI * 2)) * 60);
        }}
        onPointerUp={() => (grip.current = null)}
        onPointerCancel={() => (grip.current = null)}
      >
        <svg ref={dial} viewBox="-112 -112 224 224" className={solved ? 'solved' : ''} role="img" aria-label={`The watch says ${clock(minutes)}`}>
          <defs>
            <linearGradient id="steel" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#d5dade" />
              <stop offset="0.5" stopColor="#6c757b" />
              <stop offset="1" stopColor="#a9b1b6" />
            </linearGradient>
          </defs>
          <rect x="96" y="-7" width="15" height="14" rx="2" fill="url(#steel)" />
          <circle r="100" fill="url(#steel)" />
          <circle r="91" fill="#ddd8c6" />
          {SILT.map((d, i) => (
            <circle key={i} cx={d.x} cy={d.y} r={d.size} fill="#6f6750" opacity={d.dark} />
          ))}
          <circle r="82" fill="#8a8168" opacity="0.28" />
          <Hands minutes={STOPPED} className="shadow" />
          {Array.from({ length: 60 }, (_, i) => (
            <line key={i} y1={-88} y2={i % 5 ? -84 : -79} stroke="#1c1f22" strokeWidth={i % 5 ? 0.8 : 2.4} transform={`rotate(${i * 6})`} />
          ))}
          {Array.from({ length: 12 }, (_, i) => {
            const a = ((i + 1) / 12) * Math.PI * 2;
            return (
              <text key={i} x={Math.sin(a) * 68} y={-Math.cos(a) * 68} dy="0.35em">
                {i + 1}
              </text>
            );
          })}
          <rect x="-53" y="8" width="30" height="13" fill="#fff" stroke="#1c1f22" />
          <text x="-38" y="14.5" dy="0.35em" className="window">
            {clock(minutes)}
          </text>
          <Hands minutes={minutes} className="hands" />
          <circle r="4.5" fill="#1c1f22" />
        </svg>
      </div>
      <div className="caption">
        <h2>{clue.name}</h2>
        {solved ? (
          <>
            <p className="thought" lang={lang}>
              {say(clue.detail!.thought ?? '')}
            </p>
            <p className="found" aria-live="polite">
              {clue.detail!.text}
            </p>
            <button key="done" className="primary" autoFocus onClick={onClose}>
              Done
            </button>
          </>
        ) : (
          <>
            <SceneHelp scene="watch" step="turn" onDo={() => setTurned(STOPPED)} />
            <p>The glass is dry and clear now. The hands can still be turned.</p>
            <div className="row">
              <button autoFocus onClick={() => turn(-5)}>
                Turn back
              </button>
              <button onClick={() => turn(5)}>Turn forward</button>
              <button className="quiet" onClick={onClose}>
                Put it down
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
