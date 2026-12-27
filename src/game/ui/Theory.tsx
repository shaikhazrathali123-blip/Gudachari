'use client';

import { type RefObject, useEffect, useRef, useState } from 'react';
import { useCase } from '../missions/caseStore';
import { holds, profileWords } from '../missions/engine';
import { usePadNavigation } from './usePadNavigation';
import { useSay } from './useSay';

/** Riya's theory, beside the board: what kind of person did this, and where everyone was. */

/** Changes the player has already watched. Kept until the page closes. */
const watched = new Set<string>();

/** Scrolls to a change that is about to happen, so that nobody misses it. */
function useNotice(changing: boolean): RefObject<HTMLElement | null> {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (changing) section.current?.scrollIntoView({ block: 'nearest' });
  }, [changing]);
  return section;
}

/** The words of the profile. One is chosen for each part, and a word that is proved wrong cracks and falls off. */
export function Profile() {
  const { content, state, dispatch, round } = useCase();
  const profile = content?.mission.profile;
  const open = Boolean(profile && holds(state, profile.when));
  const broken = open ? profile!.slots.flatMap((slot) => profileWords(content!, state, slot.id).broken.map((o) => `${round} ${slot.id} ${o.id}`)) : [];
  const [seen] = useState(() => new Set(watched));
  const key = broken.join();
  useEffect(() => {
    for (const word of key.split(',')) watched.add(word);
  }, [key]);
  const section = useNotice(broken.some((word) => !seen.has(word)));
  if (!profile || !open) return null;
  return (
    <section className="profile" ref={section}>
      <h3>{profile.question}</h3>
      {profile.note && <p className="note">{profile.note}</p>}
      {profile.slots.map((slot) => {
        const words = profileWords(content!, state, slot.id);
        return (
          <fieldset key={slot.id}>
            <legend>{slot.label}</legend>
            <div className="words">
              {words.open.map((o) => (
                <button key={o.id} aria-pressed={state.profile[slot.id] === o.id} onClick={() => dispatch({ type: 'profile', slot: slot.id, option: o.id })}>
                  {o.text}
                </button>
              ))}
              {words.broken.map(
                (o) =>
                  !seen.has(`${round} ${slot.id} ${o.id}`) && (
                    <span key={o.id} className="broken" onAnimationEnd={(e) => (e.currentTarget.hidden = true)}>
                      {o.text}
                    </span>
                  ),
              )}
            </div>
          </fieldset>
        );
      })}
    </section>
  );
}

/** How long the old alibis stay before the clock turns back. */
const TURN_MS = 1300;

/** Where everyone was. When the time of death changes, the clock turns and so does everyone's alibi. */
export function Alibis({ photo }: { photo: (key: string) => string | undefined }) {
  const { content, state, round } = useCase();
  const alibis = content?.mission.alibis;
  const flips = Boolean(alibis && holds(state, alibis.flips));
  const key = `${round} alibis`;
  const [turned, setTurned] = useState(() => flips && watched.has(key));
  useEffect(() => {
    if (!flips) return;
    const id = setTimeout(() => {
      watched.add(key);
      setTurned(true);
    }, TURN_MS);
    return () => clearTimeout(id);
  }, [flips, key]);
  const section = useNotice(flips && !turned);
  if (!alibis || !holds(state, alibis.when)) return null;
  const met = alibis.people.filter((p) => state.talked.includes(p.person));
  if (met.length === 0) return null;
  return (
    <section className={turned ? 'alibis turned' : 'alibis'} ref={section} aria-live="polite">
      <h3>
        Alibis <time key={String(turned)}>{turned ? alibis.after : alibis.before}</time>
      </h3>
      <ul className="people">
        {met.map((p) => {
          const src = photo(`person-${p.person}`);
          return (
            <li key={`${p.person} ${turned}`} className={(turned ? p.safeAfter : p.safeBefore) ? 'safe' : ''}>
              <span className="portrait">{src && <img src={src} alt="" />}</span>
              <span>
                {content!.characters[p.person]!.name}
                <small>{turned ? p.after : p.before}</small>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Before naming the killer, the first ideas come back one at a time, with the moment Riya first heard each. */
export function Recall() {
  const { say, lang } = useSay();
  const { content, state, dispatch } = useCase();
  const [index, setIndex] = useState(0);
  const profile = content!.mission.profile!;
  const slot = profile.slots[index];
  const next = () => (slot ? setIndex(index + 1) : dispatch({ type: 'recall' }));
  usePadNavigation();
  const planted = slot?.planted;
  const word = planted && (planted.fact ?? slot.options.find((o) => o.id === planted.option)!.text);
  const believed = planted && (planted.fact !== undefined || state.believed.includes(planted.option));
  return (
    <div className="overlay solid recall" role="dialog" aria-modal="true" aria-label={profile.question}>
      {planted ? (
        <>
          <p key={`w${index}`} className="word">
            {word}.
          </p>
          <p key={`a${index}`} className="second">
            {believed ? 'Who told you that?' : 'You didn’t believe this one. She noticed.'}
          </p>
          <p key={`q${index}`} className="third">
            <span className="quote" lang={lang}>
              “{say(planted.quote)}”
            </span>
            <br />
            {planted.speaker}
          </p>
        </>
      ) : (
        <p key="last" className="quote">
          {profile.last}
        </p>
      )}
      <button key={`b${index}`} className="primary third" autoFocus onClick={next}>
        {slot ? 'Next' : 'Open the board'}
      </button>
    </div>
  );
}
