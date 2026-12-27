'use client';

import { useEffect, useRef, useState } from 'react';
import { hush, latch } from '../core/sound';
import { useGame } from '../core/store';
import { useCase } from '../missions/caseStore';
import { LINES, linesPicture, staffCloseUp } from '../world/ninthLine';
import { SceneHelp } from './Help';
import { MARKS, NINE, START, isLong, lay, lineStates } from './match';
import { useHandle } from './useHandle';
import { usePadNavigation } from './usePadNavigation';
import { useSay } from './useSay';

/** The staff in the picture is this many gaps high, and this wide. */
const HIGH = MARKS + 1;
const WIDE = 8.4;
/** Of the photograph: its height in gaps between lines, and its left edge from the start of the lines. */
const PHOTO = { high: 1 / LINES.step, wide: LINES.width / LINES.height / LINES.step, from: 0.04 } as const;
const STAFF_FROM = 0.05;
/** How long the quiet lasts before anybody speaks. */
const QUIET_MS = 1500;

/** The photograph of the nine lines, held up in front of the tide staff on the harbour wall. */
export function MatchPanel({ onClose }: { onClose: () => void }) {
  const { content, dispatch } = useCase();
  const { say, lang } = useSay();
  const touch = useGame((s) => s.touch);
  const stage = useRef<HTMLDivElement>(null);
  const [laid, setLaid] = useState(() => ({ ...START, fits: false }));
  const [spoken, setSpoken] = useState(false);
  const spot = content?.mission.spots.find((s) => s.puzzle === 'match');
  usePadNavigation(onClose);

  const change = (at: number, scale: number) => setLaid((l) => (l.fits ? l : lay({ at: l.at + at, scale: l.scale + scale })));
  const handle = useHandle(
    (_, dy) => change((-dy / (stage.current?.clientHeight ?? 600)) * HIGH, 0),
    (amount) => change(0, amount * 0.5),
  );

  const { fits } = laid;
  const spotId = spot?.id;
  useEffect(() => {
    if (!fits || !spotId) return;
    // The rain stops. For a moment there is nothing but the two sets of lines.
    hush.on = true;
    latch();
    const id = setTimeout(() => {
      dispatch({ type: 'prove', spot: spotId });
      setSpoken(true);
    }, QUIET_MS);
    return () => {
      clearTimeout(id);
      hush.on = false;
    };
  }, [fits, spotId, dispatch]);

  if (!content || !spot) return null;
  const percent = (gaps: number, of: number) => `${(gaps / of) * 100}%`;
  const states = lineStates(laid);
  const { at, scale } = laid;
  return (
    <div className={fits ? 'overlay inspect match fits' : 'overlay inspect match'} role="dialog" aria-modal="true" aria-label="The photograph and the tide staff">
      <div className="stage" {...handle}>
        <div className="staff" ref={stage} style={{ aspectRatio: `${WIDE} / ${HIGH}` }}>
          <img src={staffCloseUp(HIGH, WIDE)} alt="A white tide staff, marked in black" draggable={false} />
          <div
            className="laid"
            style={{
              top: percent(HIGH - at - (PHOTO.high * scale) / 2, HIGH),
              left: percent(STAFF_FROM * WIDE - PHOTO.from * PHOTO.wide * scale, WIDE),
              height: percent(PHOTO.high * scale, HIGH),
              width: percent(PHOTO.wide * scale, WIDE),
            }}
          >
            <img src={linesPicture(false)} alt="The photograph of the nine lines" draggable={false} />
            {states.map((state, i) => (
              <span key={i} className={state} style={{ top: `${(0.06 + i * LINES.step) * 100}%`, width: isLong(i + 1) ? '92%' : '56%' }} />
            ))}
          </div>
        </div>
      </div>
      <div className="caption">
        {spoken ? (
          <>
            <p className="thought" lang={lang} aria-live="polite">
              {say(content.deductions[spot.proves!]!.thought ?? '')}
            </p>
            <button key="done" className="primary" autoFocus onClick={onClose}>
              Done
            </button>
          </>
        ) : (
          <>
            {!fits && <SceneHelp scene="match" step="lay" onDo={() => setLaid({ at: 5, scale: 1, fits: true })} />}
            <p className="note" aria-live="polite">
              {fits ? '' : `${touch ? 'Drag to slide the photograph, pinch to change its size.' : 'Drag to slide the photograph, scroll to change its size.'} ${states.filter((s) => s === 'on').length} of ${NINE} lines fit.`}
            </p>
            <div className="row" inert={fits}>
              <button autoFocus onClick={() => change(0.25, 0)}>
                Up
              </button>
              <button onClick={() => change(-0.25, 0)}>Down</button>
              <button onClick={() => change(0, 0.05)}>Larger</button>
              <button onClick={() => change(0, -0.05)}>Smaller</button>
              <button className="quiet" onClick={onClose}>
                Put it away
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
