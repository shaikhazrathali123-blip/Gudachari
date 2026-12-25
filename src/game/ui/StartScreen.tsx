'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CASES } from '@/content';
import { type Save, readSaves } from '../core/saves';
import { useGame } from '../core/store';
import { usePadNavigation } from './usePadNavigation';

async function fullScreen() {
  try {
    if (document.fullscreenElement) return await document.exitFullscreen();
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    // Not every browser can lock the screen sideways. The game also works upright.
    await (screen.orientation as ScreenOrientation & { lock?: (to: string) => Promise<void> }).lock?.('landscape');
  } catch {
    // The player can still turn the phone by hand.
  }
}

export function StartScreen({ onStart }: { onStart: (mission: string, save: Save | null) => void }) {
  const [saves, setSaves] = useState<Record<string, Save> | null>(null);
  const touch = useGame((s) => s.touch);
  usePadNavigation();

  useEffect(() => {
    let open = true;
    readSaves()
      .catch(() => ({}))
      .then((found) => open && setSaves(found));
    return () => {
      open = false;
    };
  }, []);

  return (
    <div className="overlay">
      <h1>The Ninth Tide</h1>
      {[false, true].map((practice) => (
      <section key={String(practice)} className="case-list">
      {practice && <h3>Practice</h3>}
      <ul className="cases">
        {Object.values(CASES).filter((c) => c.mission.practice === practice).map(({ mission }) => {
          const save = saves?.[mission.id];
          const total = mission.objectives.length;
          const roam = mission.objectives.some((o) => o.type === 'roam');
          return (
            <li key={mission.id}>
              <div>
                <h2>{mission.title}</h2>
                <p>{roam ? 'Drive or walk anywhere' : save ? `${Math.min(save.case.objective, total)} of ${total} steps done` : 'Not started'}</p>
              </div>
              <div className="row">
                {save && (
                  <button className="primary" onClick={() => onStart(mission.id, save)}>
                    Continue
                  </button>
                )}
                <button className={save ? '' : 'primary'} disabled={!saves} onClick={() => onStart(mission.id, null)}>
                  {save ? 'Start again' : 'Start'}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      </section>
      ))}
      {touch && <p className="turn-hint">Turn your phone sideways for a wider view.</p>}
      <div className="row">
        {touch && document.fullscreenEnabled && <button onClick={() => void fullScreen()}>Full screen</button>}
        <Link href="/">Back to title</Link>
      </div>
    </div>
  );
}
