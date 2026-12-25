'use client';

import { useEffect } from 'react';
import { radioCrackle } from '../core/sound';
import { useCase } from '../missions/caseStore';

/** The radio briefing as subtitles. A line that is cut short by a menu plays again afterwards. */
export function Radio() {
  const index = useCase((s) => s.state.radio);
  const line = useCase((s) => s.content?.mission.radio[s.state.radio]);

  useEffect(() => {
    if (!line) return;
    radioCrackle();
    const id = setTimeout(() => useCase.getState().dispatch({ type: 'radio' }), line.seconds * 1000);
    return () => clearTimeout(id);
  }, [line]);

  return (
    line && (
      <p className="radio" key={index}>
        <strong>{line.speaker}</strong> {line.text}
      </p>
    )
  );
}
