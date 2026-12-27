'use client';

import { useEffect, useState } from 'react';
import { SCENE_SECONDS, night, playNight } from '../core/night';
import { useCase } from '../missions/caseStore';
import { nightFlag } from '../missions/engine';
import { SceneHelp } from './Help';
import { usePadNavigation } from './usePadNavigation';
import { useSay } from './useSay';

/** Riya says what she thinks this long before a scene is over. */
const SPEAKS_BEFORE = 1.6;

/** Rebuilding the night. Every answer is acted out, so a wrong one shows for itself why it cannot be true. */
export function NightPanel({ onClose }: { onClose: () => void }) {
  const { content, state, dispatch } = useCase();
  const { say, lang } = useSay();
  /** What is being watched: an answer, or the whole night. */
  const [watching, setWatching] = useState<{ question: string; choice: number } | 'whole' | null>(() => {
    // Coming back after the last answer goes straight to the end.
    const asked = content?.mission.night?.questions.every((q) => state.flags.includes(nightFlag(q.id)));
    return asked ? 'whole' : null;
  });
  const [spoken, setSpoken] = useState(false);
  const [tried, setTried] = useState(0);
  usePadNavigation(onClose);

  const plan = content?.mission.night;
  const spot = content?.mission.spots.find((s) => s.puzzle === 'night');
  const open = plan?.questions.find((q) => !state.flags.includes(nightFlag(q.id)));
  const answer = watching && watching !== 'whole' ? plan?.questions.find((q) => q.id === watching.question)?.choices[watching.choice] : undefined;
  const scene = watching === 'whole' ? 'whole' : (answer?.scene ?? null);

  useEffect(() => {
    playNight(scene ?? 'wait');
    if (!scene) return;
    // Follows the scene itself, so that a slow computer does not hear the end before it is seen.
    const from = performance.now();
    const id = setInterval(() => {
      const seconds = SCENE_SECONDS[scene] - SPEAKS_BEFORE;
      if (night.time < seconds && performance.now() - from < seconds * 3000) return;
      clearInterval(id);
      setSpoken(true);
    }, 100);
    return () => clearInterval(id);
  }, [scene, tried]);

  if (!plan || !spot) return null;

  const choose = (question: string, choice: number) => {
    setSpoken(false);
    setTried((n) => n + 1);
    setWatching({ question, choice });
  };
  const next = () => {
    setSpoken(false);
    if (answer?.right && watching && watching !== 'whole') {
      const last = plan.questions.at(-1)!.id === watching.question;
      dispatch({ type: 'rebuild', ...watching });
      setWatching(last ? 'whole' : null);
    } else setWatching(null);
  };
  const finish = () => {
    dispatch({ type: 'prove', spot: spot.id });
    onClose();
  };

  if (watching) {
    const line = watching === 'whole' ? plan.last : answer?.after;
    return (
      <div className="overlay rebuild" role="dialog" aria-modal="true" aria-label="Rebuilding the night">
        <div className="caption" aria-live="polite">
          {spoken ? (
            <>
              <p className="thought" lang={lang}>
                {line && say(line.text)}
              </p>
              <button key="next" className="primary" autoFocus onClick={watching === 'whole' ? finish : next}>
                {watching === 'whole' ? 'Done' : answer?.right ? 'Go on' : 'Think again'}
              </button>
            </>
          ) : (
            <button className="quiet" autoFocus onClick={() => setSpoken(true)}>
              Skip
            </button>
          )}
        </div>
      </div>
    );
  }
  if (!open) return null;
  return (
    <div className="overlay rebuild" role="dialog" aria-modal="true" aria-label="Rebuilding the night">
      <div className="caption">
        <SceneHelp scene="night" step={`${open.id} ${tried}`} onDo={() => choose(open.id, open.choices.findIndex((x) => x.right))} />
        <h2>{open.text}</h2>
        <div className="row">
          {open.choices.map((choice, i) => (
            <button key={choice.text} autoFocus={i === 0} onClick={() => choose(open.id, i)}>
              {choice.text}
            </button>
          ))}
        </div>
        <button className="quiet" onClick={onClose}>
          Look around more
        </button>
      </div>
    </div>
  );
}
