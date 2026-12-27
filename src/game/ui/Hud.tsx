'use client';

import { useEffect } from 'react';
import { type Action, keyLabel } from '../core/bindings';
import { useGame, useSettings } from '../core/store';
import { useCase } from '../missions/caseStore';
import { currentObjective, holds } from '../missions/engine';
import { WorldHelp } from './Help';
import { LifeHud } from './LifeHud';
import { Minimap } from './Minimap';
import { Radio } from './Radio';
import { useSay } from './useSay';
import { useTargetLabel } from './useTargetLabel';

const THOUGHT_MS = 6000;
const AUTO_HINT = { off: 'Auto walk', walk: 'Walking: press to run', run: 'Running: press to stop' } as const;

export function Hud() {
  const keys = useSettings((s) => s.bindings);
  const { touch, driving, auto, level, meter, saveFailed, seenThought } = useGame();
  const { say } = useSay();
  const action = useTargetLabel();
  const objective = useCase((s) => s.content && currentObjective(s.content, s.state));
  const { content, state } = useCase();
  const extras = driving ? [] : (content?.mission.extras ?? []).filter((e) => holds(state, e.when) && !holds(state, e.done));
  const thought = useCase((s) => s.state.thought);
  const showThought = thought.n > seenThought;

  useEffect(() => {
    if (!showThought) return;
    const id = setTimeout(() => useGame.getState().set({ seenThought: thought.n }), THOUGHT_MS);
    return () => clearTimeout(id);
  }, [showThought, thought.n]);

  const key = (a: Action) => <kbd>{keyLabel(keys[a])}</kbd>;

  return (
    <>
      <div className="objective" aria-live="polite">
        <p>{state.faceoff?.objective ?? objective?.text}</p>
        {extras.map((e) => {
          const count = e.done.filter((c) => holds(state, [c])).length;
          return (
            <p key={e.text} className="extra">
              Optional: {e.text}
              {e.done.length > 1 && ` (${count} of ${e.done.length})`}
            </p>
          );
        })}
        {meter && <p className="meter">{meter}</p>}
        {saveFailed && <p className="warning">Your progress is not being saved. Check that this browser allows storage.</p>}
      </div>
      {level === 'city' && <Minimap />}
      {level === 'city' && <LifeHud />}
      {action && !touch && (
        <div className="prompt">
          {key('interact')} {action}
        </div>
      )}
      <div className="captions" aria-live="polite">
        {showThought && (
          <p className="thought" key={thought.n}>
            {say(thought.text)}
          </p>
        )}
        <Radio />
        <WorldHelp />
      </div>
      {!touch && (
        <div className="hints">
          {driving ? (
            <>
              <span>{key('forward')} Accelerate</span>
              <span>{key('back')} Brake, reverse</span>
              <span>
                {key('left')}
                {key('right')} Steer
              </span>
              <span>{key('handbrake')} Handbrake</span>
            </>
          ) : (
            <>
              <span>
                {key('forward')}
                {key('left')}
                {key('back')}
                {key('right')} Move
              </span>
              <span>{key('sprint')} Sprint</span>
              <span className={auto === 'off' ? undefined : 'on'}>
                {key('auto')} {AUTO_HINT[auto]}
              </span>
              <span>{key('crouch')} Crouch</span>
              <span>{key('focus')} Focus</span>
            </>
          )}
          {level === 'city' ? <span>{key('map')} Map</span> : <span>{key('board')} Board</span>}
          <span>{key('pause')} Pause</span>
        </div>
      )}
    </>
  );
}
