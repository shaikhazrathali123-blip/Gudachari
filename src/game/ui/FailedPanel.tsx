'use client';

import { useGame } from '../core/store';
import { usePadNavigation } from './usePadNavigation';

/** Shown when the mission has failed. The only way on is back to the checkpoint. */
export function FailedPanel({ onRetry }: { onRetry: () => void }) {
  const failure = useGame((s) => s.failure);
  usePadNavigation();
  return (
    <div className="overlay" role="alertdialog" aria-modal="true" aria-labelledby="failed-title" aria-describedby="failed-reason">
      <div className="menu">
        <h2 id="failed-title">Mission failed</h2>
        <p id="failed-reason">{failure}</p>
        <button
          className="primary"
          autoFocus
          onClick={onRetry}
          onKeyDown={(e) => {
            // A key still held from play must not press the button.
            if (e.repeat) e.preventDefault();
          }}
        >
          Return to last checkpoint
        </button>
      </div>
    </div>
  );
}
