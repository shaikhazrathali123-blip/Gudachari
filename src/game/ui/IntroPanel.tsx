'use client';

import { useGame } from '../core/store';
import { useCase } from '../missions/caseStore';
import { CityMap } from './CityMap';
import { usePadNavigation } from './usePadNavigation';

export const TOUCH_HELP =
  'Left thumb walks: push it past the ring to run. Drag on the right side to look around. Tap Focus to make nearby clues glow.';

export const DRIVE_HELP = 'Driving: left thumb steers. Hold Go to accelerate, and Brake to slow down or reverse.';

export function IntroPanel({ onClose }: { onClose: () => void }) {
  const mission = useCase((s) => s.content?.mission);
  const { touch, driving } = useGame();
  usePadNavigation(onClose);
  if (!mission) return null;
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={mission.title}>
      <h1>{mission.title}</h1>
      <p className="lead">{mission.intro}</p>
      {touch && <p className="note">{driving ? DRIVE_HELP : TOUCH_HELP}</p>}
      <button className="primary" autoFocus onClick={onClose}>
        Begin
      </button>
    </div>
  );
}

export function EndingPanel({ onLeave, onRestart }: { onLeave: () => void; onRestart: () => void }) {
  const { content, state } = useCase();
  const { outcome } = state;
  usePadNavigation();
  if (!outcome || !content) return null;
  const { next, practice, clues } = content.mission;
  const found = clues.filter((id) => state.clues.includes(id)).length;
  return (
    <div className="overlay solid" role="dialog" aria-modal="true" aria-label={outcome.title}>
      <h1>{outcome.title}</h1>
      <p className="lead">{outcome.text}</p>
      {!practice && (
        <p>
          Evidence found: {found} of {clues.length}.
          {found < clues.length && ' The rest will be waiting in the evidence room.'}
        </p>
      )}
      {next && <CityMap next={next} />}
      <div className="row">
        <button className="primary" autoFocus onClick={onLeave}>
          Choose another case
        </button>
        <button onClick={onRestart}>Play again</button>
      </div>
    </div>
  );
}
