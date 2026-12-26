'use client';

import { useEffect, useState } from 'react';

const UPRIGHT = '(orientation: portrait) and (max-width: 48rem)';

/** Asks for the phone to be held sideways. It can be refused, for players who cannot turn it. */
export function TurnPhone() {
  const [upright, setUpright] = useState(() => window.matchMedia(UPRIGHT).matches);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(UPRIGHT);
    const update = () => setUpright(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  if (!upright || refused) return null;
  return (
    <div className="overlay series turn-phone" role="dialog" aria-modal="true" aria-label="Turn your phone sideways">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2" aria-hidden>
        <rect x="7" y="2.5" width="10" height="19" rx="1.8" />
        <path d="M11 19.2h2" strokeLinecap="round" />
      </svg>
      <h2>Turn your phone sideways</h2>
      <p>If nothing happens, turn off the rotation lock in your phone’s quick settings.</p>
      <button className="quiet" onClick={() => setRefused(true)}>
        Play upright
      </button>
    </div>
  );
}
