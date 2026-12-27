'use client';

import { useEffect, useRef, useState } from 'react';
import { onFace, shot } from '../core/shot';
import { useCase } from '../missions/caseStore';
import { answerFaceoff } from '../missions/verdict';
import { type Subject, useCasePhotos } from './CasePhotos';
import { Box } from './TalkPanel';
import { usePadNavigation } from './usePadNavigation';
import { useSay } from './useSay';

const FAR = 1.7;
const NEAR = 0.85;

/** Facing the killer. She lies, and the player breaks each lie with one clue. The server decides what works. */
export function FaceoffPanel({ onClose }: { onClose: () => void }) {
  const { content, state, dispatch } = useCase();
  const { faceoff } = state;
  const { say } = useSay();
  // Every answer brings new lines, so the count starts again with each one.
  const turn = faceoff && `${faceoff.now.step} ${faceoff.wrong} ${faceoff.outcome !== null}`;
  const [heard, setHeard] = useState({ turn, lines: 0 });
  const read = heard.turn === turn ? heard.lines : 0;
  const [status, setStatus] = useState<'idle' | 'sending' | 'failed'>('idle');
  const { photo, booth } = useCasePhotos(state.clues.flatMap((id): Subject[] => (content?.clues[id] ? [{ key: id, clue: content.clues[id] }] : [])));
  const over = Boolean(faceoff?.outcome);
  usePadNavigation(() => !over && onClose());

  const person = faceoff?.person;
  const close = useRef(0);
  useEffect(() => {
    close.current = faceoff?.now.close ?? 0;
  }, [faceoff?.now.close]);
  useEffect(() => {
    if (!person) return;
    shot.current = onFace(person, () => FAR + (NEAR - FAR) * close.current, 0.28, true);
    return () => {
      shot.current = null;
    };
  }, [person]);

  if (!content || !faceoff) return null;
  const { now, said, outcome, wrong } = faceoff;
  const line = said[read];
  const role = content.characters[faceoff.person]!.role;

  const next = () => {
    if (outcome && read + 1 >= said.length) dispatch({ type: 'outcome', outcome });
    else setHeard({ turn, lines: read + 1 });
  };
  const answer = async (choice: string | number) => {
    setStatus('sending');
    const sent = await answerFaceoff(choice);
    setStatus(sent.ok ? 'idle' : 'failed');
  };

  if (line) {
    const hers = line.speaker === content.characters[faceoff.person]!.name;
    return (
      <div className="faceoff">
        <Box name={line.speaker} role={hers ? role : ''} text={say(line.text, faceoff.english)}>
          <button key={`${now.step}-${wrong}-${read}`} className="primary" autoFocus onClick={next}>
            {say('Munduku')}
          </button>
        </Box>
      </div>
    );
  }

  const sending = status === 'sending';
  return (
    <div className="faceoff">
      <Box name={now.speaker ?? content.characters[faceoff.person]!.name} role={now.speaker ? '' : role} text={say(now.text, faceoff.english)}>
        {now.kind === 'reply' ? (
          now.replies.map((text, i) => (
            <button key={text} autoFocus={i === 0} disabled={sending} onClick={() => void answer(i)}>
              {say(text, faceoff.english)}
            </button>
          ))
        ) : now.kind === 'play' ? (
          <button className="primary" autoFocus disabled={sending} lang="en" onClick={() => void answer('play')}>
            Press play
          </button>
        ) : (
          <div className="proofs" lang="en">
            {now.cards.filter((id) => state.clues.includes(id)).map((id, i) => (
              <button key={id} autoFocus={i === 0} disabled={sending} onClick={() => void answer(id)}>
                {photo(id) ? <img src={photo(id)} alt="" /> : <span className="blank" />}
                {content.clues[id]!.name}
              </button>
            ))}
          </div>
        )}
        <button className="quiet" disabled={sending} onClick={onClose}>
          Step back
        </button>
        {status === 'failed' && (
          <p role="alert" lang="en">
            That could not be sent. Check your connection and try again.
          </p>
        )}
      </Box>
      {booth}
    </div>
  );
}
