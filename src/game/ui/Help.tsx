'use client';

import { useEffect, useState } from 'react';
import type { Help } from '@/content/schema';
import { useCase } from '../missions/caseStore';
import { holds, radioLine } from '../missions/engine';
import { useSay } from './useSay';

/** Seconds without anything new before somebody helps, and again before they help more. */
export const HELP_SECONDS = 40;
/** Out in the world, a hint is shown for this long. */
const SHOWN_SECONDS = 9;

/** Seconds spent on each step, so that looking at the board in between does not start the count again. */
const spent = new Map<string, number>();

/** How long the player has been at `step` with nothing new. */
function useSeconds(step: string): number {
  const round = useCase((s) => s.round);
  const key = `${round} ${step}`;
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      if (document.hidden) return;
      spent.set(key, (spent.get(key) ?? 0) + 1);
      setTick((n) => n + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [key]);
  return spent.get(key) ?? 0;
}

/** 0 is no help, 1 a nudge, 2 plain words, and 3 an offer to do it. */
export const helpLevel = (seconds: number) => Math.min(3, Math.floor(seconds / HELP_SECONDS));

function Words({ help, level }: { help: Help; level: number }) {
  const { say, lang } = useSay();
  return (
    <p className="radio" lang={lang}>
      <strong>{help.speaker}</strong> {say(level > 1 ? help.plainly : help.nudge)}
    </p>
  );
}

/** Help inside a hands-on scene. `step` changes whenever the player tries something new. */
export function SceneHelp({ scene, step, onDo }: { scene: NonNullable<Help['in']>; step: string; onDo: () => void }) {
  const help = useCase((s) => s.content?.mission.help.find((h) => h.in === scene && holds(s.state, h.when)));
  const level = helpLevel(useSeconds(`${scene} ${step}`));
  if (level === 0) return null;
  return (
    <div className="help" aria-live="polite">
      {help && <Words help={help} level={level} />}
      {level > 2 && <button onClick={onDo}>Let Riya do it</button>}
    </div>
  );
}

/** Help while walking about. Waits its turn behind the radio. */
export function WorldHelp() {
  const { content, state } = useCase();
  const step = [state.objective, state.clues, state.details, state.deductions, state.flags, state.talked].map((x) => (typeof x === 'number' ? x : x.length)).join();
  const seconds = useSeconds(`world ${step}`);
  const help = content?.mission.help.find((h) => !h.in && holds(state, h.when));
  if (!help || seconds < HELP_SECONDS || seconds % HELP_SECONDS >= SHOWN_SECONDS || radioLine(content!, state)) return null;
  return <Words help={help} level={helpLevel(seconds)} />;
}
