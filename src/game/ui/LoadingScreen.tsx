'use client';

import { type ReactNode, useEffect, useState } from 'react';
import './loading.css';
import { loading } from './loadingProgress';

const STEP_MS = 120;
const TIP_MS = 4200;

const TIPS = [
  'People lie. Objects do not.',
  'Silence is a question too.',
  'Use Focus when you are stuck. Nearby clues start to glow.',
  'Turn every object over. The back often matters more than the front.',
  'Two facts that cannot both be true are worth more than ten that can.',
  'The board tells you what is missing.',
];

/** One shot from a film: the detective far away in the mist. The camera comes nearer and a line of light grows as the game arrives. `last` is the one that ends with the game. */
export function LoadingScreen({ last = false }: { last?: boolean }) {
  const [done, setDone] = useState(loading.shown);
  const [tip, setTip] = useState(0);

  useEffect(() => {
    const rise = setInterval(() => {
      // Follows what has arrived, and always creeps a little, so it never looks stuck.
      const goal = Math.max(0.12 + 0.88 * loading.value, loading.shown + 0.02);
      loading.shown = Math.min(0.97, loading.shown + (goal - loading.shown) * 0.16);
      setDone(loading.shown);
    }, STEP_MS);
    const turn = setInterval(() => setTip((n) => n + 1), TIP_MS);
    return () => {
      clearInterval(rise);
      clearInterval(turn);
      if (last) loading.shown = 0;
    };
  }, [last]);

  return (
    <div className="overlay solid series loading">
      <div className="shot" aria-hidden>
        <img src="/assets/art/far.webp" alt="" fetchPriority="high" style={{ transform: `scale(${1 + 0.22 * done})` }} />
        <i className="mist" />
        <i className="mist near" />
      </div>
      {/* The start menu comes next, and must not appear without its picture. */}
      <link rel="preload" as="image" href="/assets/art/near.webp" />
      <div className="title">
        <h1 className="film">Gudachari</h1>
      </div>
      <div className="words">
        <p className="tip" key={tip} aria-hidden>
          {TIPS[tip % TIPS.length]}
        </p>
        <p className="state" role="status">
          Loading <span aria-hidden>{Math.round(done * 100)}%</span>
        </p>
      </div>
      <div className="bar" aria-hidden>
        <i style={{ transform: `scaleX(${done})` }} />
      </div>
    </div>
  );
}

export function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="overlay solid series" role="alert">
      <h1>{title}</h1>
      <p>{children}</p>
    </div>
  );
}
