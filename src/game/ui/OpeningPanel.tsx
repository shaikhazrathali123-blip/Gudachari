'use client';

import { useEffect, useState } from 'react';
import { type Cue, hush, playCue } from '../core/sound';
import { useCase } from '../missions/caseStore';
import { usePadNavigation } from './usePadNavigation';
import { useSay } from './useSay';

/** For players who cannot hear them. */
const CAPTIONS: Partial<Record<string, string>> = {
  drip: 'Water drips in a tunnel',
  intercom: 'An old speaker crackles',
  gate: 'Something heavy slides open',
  flood: 'Water, coming fast',
  rain: 'Rain',
};

/** A black screen with only sound and subtitles. */
export function OpeningPanel({ onClose }: { onClose: () => void }) {
  const steps = useCase((s) => s.content?.mission.opening) ?? [];
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const { say, lang } = useSay();
  usePadNavigation(onClose);

  useEffect(() => {
    hush.on = true;
    return () => {
      hush.on = false;
    };
  }, []);

  useEffect(() => {
    if (!step) return onClose();
    const { sound, seconds } = step;
    if (sound === 'rain') hush.on = false;
    const stop = sound && sound !== 'silence' && sound !== 'rain' ? playCue(sound satisfies Cue, seconds) : undefined;
    const id = setTimeout(() => setIndex((i) => i + 1), seconds * 1000);
    return () => {
      clearTimeout(id);
      stop?.();
    };
    // `onClose` is a new function on every render, and must not start the sound again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  return (
    <div className="overlay black" role="dialog" aria-modal="true" aria-label="Opening scene">
      {step && (
        <div aria-live="polite">
          <p className="subtitle" lang={lang}>
            {step.text && (
              <>
                <strong>{step.speaker}</strong>
                {say(step.text)}
              </>
            )}
          </p>
          <p className="sound">{step.sound && CAPTIONS[step.sound]}</p>
        </div>
      )}
      <button className="quiet skip" autoFocus onClick={onClose}>
        Skip
      </button>
    </div>
  );
}
