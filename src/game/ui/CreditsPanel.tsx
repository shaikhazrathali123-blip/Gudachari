'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Vector3 } from 'three';
import { keyLabel } from '../core/bindings';
import { session } from '../core/session';
import { shot } from '../core/shot';
import { playCue } from '../core/sound';
import { useGame, useSettings } from '../core/store';
import { useCase } from '../missions/caseStore';
import { accuse } from '../missions/verdict';
import { usePadNavigation } from './usePadNavigation';
import { useSay } from './useSay';

const TICK_MS = 100;
const TEAR_MS = 700;
/** The case counts as closed this long before the prompt goes away for good. */
const LAST_SECOND = 1;
const PAD_X = 2;

/** The case is closed, and the credits play over the harbour. Unless the player looks again. */
export function CreditsPanel() {
  const { content, dispatch } = useCase();
  const { say, lang } = useSay();
  const credits = content?.mission.credits;
  const [time, setTime] = useState(0);
  const [torn, setTorn] = useState(false);
  const [failed, setFailed] = useState(false);
  const finished = useRef(false);
  const touch = useGame((s) => s.touch);
  const key = useSettings((s) => s.bindings.interact);
  usePadNavigation();

  // The camera drifts along the harbour wall, and stops where it matters.
  useEffect(() => {
    if (!credits) return;
    const { from, to, lookFrom, lookTo } = credits.shot;
    const [a, b, c, d] = [new Vector3(...from), new Vector3(...to), new Vector3(...lookFrom), new Vector3(...lookTo)];
    const look = new Vector3();
    let t = 0;
    shot.current = (camera, dt) => {
      t = Math.min(1, t + dt / credits.prompt.at);
      const eased = t * t * (3 - 2 * t);
      camera.position.lerpVectors(a, b, eased);
      camera.lookAt(look.lerpVectors(c, d, eased));
    };
    return () => {
      shot.current = null;
    };
  }, [credits]);

  useEffect(() => {
    if (!credits) return;
    const started = performance.now();
    const id = setInterval(() => setTime(Math.min(credits.seconds, (performance.now() - started) / 1000)), TICK_MS);
    return () => clearInterval(id);
  }, [credits]);

  const asking = credits !== undefined && time >= credits.prompt.at && time < credits.seconds - LAST_SECOND;
  const over = credits !== undefined && time >= credits.seconds;

  useEffect(() => (credits && !torn ? playCue('music', credits.prompt.at) : undefined), [credits, torn]);
  useEffect(() => (credits && asking && !torn ? playCue('closer', credits.seconds - credits.prompt.at) : undefined), [credits, asking, torn]);

  const close = useCallback(async () => {
    setFailed(false);
    if (!(await accuse(credits!.suspect, true)).ok) setFailed(true);
  }, [credits]);
  useEffect(() => {
    if (!over || torn || finished.current) return;
    finished.current = true;
    void close();
  }, [over, torn, close]);

  const again = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    setTorn(true);
  }, []);
  useEffect(() => {
    if (!torn || !credits) return;
    const id = setTimeout(() => {
      const [x, y, z] = credits.back.position;
      const { facing } = credits.back;
      session.player?.restore({ x, y, z, yaw: facing, pitch: 0.1, facing, crouch: false });
      // This also closes the screen.
      dispatch({ type: 'again' });
    }, TEAR_MS);
    return () => clearTimeout(id);
  }, [torn, credits, dispatch]);

  useEffect(() => {
    if (!asking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === key && !e.repeat) again();
    };
    window.addEventListener('keydown', onKey);
    const pad = setInterval(() => {
      if (navigator.getGamepads?.().some((p) => p?.connected && p.buttons[PAD_X]?.pressed)) again();
    }, TICK_MS / 2);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearInterval(pad);
    };
  }, [asking, key, again]);

  if (!credits) return null;
  const line = credits.lines.find((l) => time >= l.at && time < l.at + l.seconds);
  return (
    <div className={`overlay credits${asking ? ' stutter' : ''}${torn ? ' torn' : ''}`} role="dialog" aria-modal="true" aria-label="Credits">
      <h1 className="closed">Case closed</h1>
      <div className="shake">
        <div className="roll" style={{ animationDuration: `${credits.seconds}s`, animationDelay: '4s' }}>
          {credits.roll.map((r) => (
            <p key={r.title}>
              {r.title}
              {r.names.map((n) => (
                <strong key={n}>{n}</strong>
              ))}
            </p>
          ))}
        </div>
      </div>
      <div className="captions" aria-live="polite">
        {line && !torn && (
          <p className="radio" lang={lang}>
            <strong>{line.speaker}</strong> {say(line.text)}
          </p>
        )}
        {failed && (
          <p role="alert">
            The charge could not be sent. Check your connection. <button onClick={() => void close()}>Try again</button>
          </p>
        )}
      </div>
      {asking && !torn && (
        <button className="again" autoFocus onClick={again}>
          {!touch && <kbd>{keyLabel(key)}</kbd>} {credits.prompt.text}
        </button>
      )}
    </div>
  );
}
