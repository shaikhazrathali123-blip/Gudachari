'use client';

import { useGame } from '../core/store';
import { useCase } from '../missions/caseStore';
import { CityMap } from './CityMap';
import { usePadNavigation } from './usePadNavigation';

export const TOUCH_HELP =
  'Left thumb walks: push it past the ring to run, and up onto the lock to keep running. Tap Auto to walk without holding, again to run, and once more to stop. Drag on the right side to look around, and swipe fast to turn further. The eye makes nearby clues glow.';

export const DRIVE_HELP = 'Driving: slide your left thumb along the bar to steer, further for a sharper turn. On the right, hold Go to accelerate, and Brake to slow down or reverse. You can slide from one to the other.';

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
  const { content, state, dispatch } = useCase();
  const { outcome } = state;
  usePadNavigation();
  if (!outcome || !content) return null;
  const { next, practice, clues } = content.mission;
  const found = clues.filter((id) => state.clues.includes(id)).length;
  // The credits ran to the end. Nothing is lost: the player goes back to the moment before them.
  if (outcome.verdict === 'wrong' && content.mission.credits) {
    return (
      <div className="overlay solid" role="dialog" aria-modal="true" aria-label={outcome.title}>
        <h1>{outcome.title}</h1>
        <p className="lead ending">{outcome.text}</p>
        <button className="primary" autoFocus onClick={() => dispatch({ type: 'return' })}>
          Go back to the harbour
        </button>
      </div>
    );
  }
  return (
    <div className="overlay solid" role="dialog" aria-modal="true" aria-label={outcome.title}>
      <h1>{outcome.title}</h1>
      <p className="lead ending">{outcome.text}</p>
      {!practice && (
        <p>
          Evidence found: {found} of {clues.length}.
        </p>
      )}
      {next && <CityMap next={next} />}
      <div className="row">
        <button className="primary" autoFocus onClick={onLeave}>
          Back to the menu
        </button>
        <button onClick={onRestart}>Play again</button>
      </div>
    </div>
  );
}
