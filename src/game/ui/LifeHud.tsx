'use client';

import { useEffect, useRef } from 'react';
import { heatReadout } from '../ai/heatSim';
import { useGame } from '../core/store';
import './life.css';

const UPDATE_MS = 200;
const MESSAGE_MS = 4000;
/** The last message shown. Kept while other screens are open, so closing one does not show it again. */
let told = 0;

/** Heat, health and ammunition. */
export function LifeHud() {
  const heat = useGame((s) => s.heat);
  const health = useGame((s) => Math.ceil(s.health));
  const ammo = useGame((s) => s.ammo);
  const debug = useGame((s) => s.debug);
  const left = useRef<HTMLParagraphElement>(null);
  const message = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let until = 0;
    const update = () => {
      const level = useGame.getState().heat;
      const { left: rest, seen, message: m } = heatReadout;
      const text = level === 0 ? '' : level === 1 ? `Leave the area: ${Math.ceil(rest)} m` : seen ? 'Seen by police' : `Stay hidden: ${Math.ceil(rest)} s`;
      if (left.current && left.current.textContent !== text) left.current.textContent = text;
      if (!message.current) return;
      const now = performance.now();
      if (m.n !== told) {
        told = m.n;
        until = now + MESSAGE_MS;
        message.current.textContent = m.text;
      } else if (until && now > until) {
        until = 0;
        message.current.textContent = '';
      }
    };
    update();
    const id = setInterval(update, UPDATE_MS);
    return () => clearInterval(id);
  }, []);

  return (
    <>
      <div className={debug ? 'life-hud with-debug' : 'life-hud'}>
        <div className="heat" role="img" aria-label={`Police heat ${heat} of 3`}>
          {[1, 2, 3].map((n) => (
            <i key={n} className={n <= heat ? 'on' : undefined} />
          ))}
        </div>
        <p ref={left} className="left" />
        {health < 100 && <meter min={0} max={100} low={35} value={health} aria-label="Health" />}
        <p>Ammo {ammo}</p>
      </div>
      <p ref={message} className="life-message" role="status" />
    </>
  );
}
