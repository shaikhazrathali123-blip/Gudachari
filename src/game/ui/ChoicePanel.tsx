'use client';

import { useState } from 'react';
import { useCase } from '../missions/caseStore';
import { currentObjective } from '../missions/engine';
import { Box } from './TalkPanel';
import { usePadNavigation } from './usePadNavigation';
import { useSay } from './useSay';

/** Somebody says something that needs an answer. The player cannot leave without choosing. */
export function ChoicePanel() {
  const { content, state, dispatch } = useCase();
  const { say } = useSay();
  const [read, setRead] = useState(0);
  usePadNavigation();
  const objective = content && currentObjective(content, state);
  if (objective?.type !== 'choice') return null;
  const line = objective.lines[Math.min(read, objective.lines.length - 1)]!;
  const last = read >= objective.lines.length - 1;
  return (
    <Box name={line.speaker} role="" text={say(line.text)}>
      {last ? (
        objective.options.map((o, i) => (
          <button key={o.text} autoFocus={i === 0} onClick={() => dispatch({ type: 'decide', option: i })}>
            {o.text}
          </button>
        ))
      ) : (
        <button key={`next-${read}`} className="primary" autoFocus onClick={() => setRead(read + 1)}>
          {say('Munduku')}
        </button>
      )}
    </Box>
  );
}
