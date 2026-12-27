'use client';

import { useEffect } from 'react';
import { radioCrackle } from '../core/sound';
import { useCase } from '../missions/caseStore';
import { radioLine } from '../missions/engine';
import { useSay } from './useSay';

/** What is said over the radio or beside Riya, as subtitles. A line that is cut short by a menu plays again afterwards. */
export function Radio() {
  const index = useCase((s) => s.state.radio);
  const line = useCase((s) => s.content && radioLine(s.content, s.state));

  const { say, lang } = useSay();

  useEffect(() => {
    if (!line) return;
    if (!line.inPerson) radioCrackle();
    const id = setTimeout(() => useCase.getState().dispatch({ type: 'radio' }), line.seconds * 1000);
    return () => clearTimeout(id);
  }, [line]);

  return (
    line && (
      <p className="radio" key={index} lang={lang}>
        <strong>{line.speaker}</strong> {say(line.text)}
      </p>
    )
  );
}
