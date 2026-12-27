'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CASES } from '@/content';
import { CURRENT } from '@/content/current';
import { type Save, readSaves } from '../core/saves';
import { goSideways, openedAsApp } from '../core/screen';
import { useGame } from '../core/store';
import { LanguageButton } from './LanguageSetting';
import { Trailer } from './Trailer';
import { usePadNavigation } from './usePadNavigation';

const STORIES = Object.values(CASES).filter((c) => !c.mission.practice);
const THIS_WEEK = STORIES.find((c) => c.mission.title === CURRENT.title) ?? STORIES[0]!;

/** Players see the story only. Practice is for building the game, or for anyone who adds ?practice to the address. */
const showPractice = () => process.env.NODE_ENV !== 'production' || new URLSearchParams(window.location.search).has('practice');

export function StartScreen({ onStart }: { onStart: (mission: string, save: Save | null) => void }) {
  const [saves, setSaves] = useState<Record<string, Save> | null>(null);
  /** The name of the open list, or null for the case of the week. */
  const [list, setList] = useState<string | null>(null);
  const [lists] = useState(() =>
    [
      { name: 'Earlier cases', cases: STORIES.filter((c) => c !== THIS_WEEK) },
      { name: 'Practice', cases: showPractice() ? Object.values(CASES).filter((c) => c.mission.practice) : [] },
    ].filter((l) => l.cases.length > 0),
  );
  const touch = useGame((s) => s.touch);
  // The only thing here to go back from is the trailer.
  usePadNavigation(() => document.querySelector<HTMLDialogElement>('dialog[open]')?.close());

  useEffect(() => {
    let open = true;
    readSaves()
      .catch(() => ({}))
      .then((found) => open && setSaves(found));
    return () => {
      open = false;
    };
  }, []);

  const buttons = (id: string) => {
    const save = saves?.[id];
    return (
      <div className="row">
        {save && (
          <button className="primary" onClick={() => onStart(id, save)}>
            Continue
          </button>
        )}
        <button className={save ? 'plain' : 'primary'} disabled={!saves} onClick={() => onStart(id, null)}>
          {save ? 'Start again' : 'Start'}
        </button>
      </div>
    );
  };
  const open = lists.find((l) => l.name === list);

  return (
    <div className="overlay solid series start">
      <img className="shot" src="/assets/art/near.webp" alt="" fetchPriority="high" />
      <div className="lobby">
        <header>
          <Link className="name" href="/">
            Gudachari
          </Link>
        </header>

        {open ? (
          <section className="list">
            <h1>{open.name}</h1>
            <ul>
              {open.cases.map(({ mission }) => (
                <li key={mission.id}>
                  <h2>{mission.title}</h2>
                  {buttons(mission.id)}
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <section className="case">
            <h1>{THIS_WEEK.mission.title}</h1>
            <p>{CURRENT.teaser}</p>
            {buttons(THIS_WEEK.mission.id)}
            {CURRENT.trailer && <Trailer film={CURRENT.trailer} title={THIS_WEEK.mission.title} />}
          </section>
        )}

        <footer>
          {open && (
            <button className="plain" onClick={() => setList(null)}>
              Back
            </button>
          )}
          {!open &&
            lists.map((l) => (
              <button key={l.name} className="plain" onClick={() => setList(l.name)}>
                {l.name}
              </button>
            ))}
          <LanguageButton />
          {touch && document.fullscreenEnabled && (
            <button className="plain" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : goSideways())}>
              Full screen
            </button>
          )}
          {touch && !document.fullscreenEnabled && !openedAsApp() && <p className="note">For full screen on an iPhone: tap Share, then Add to Home Screen, and open the game from its icon.</p>}
        </footer>
      </div>
    </div>
  );
}
