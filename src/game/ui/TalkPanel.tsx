'use client';

import { useEffect, useState } from 'react';
import { onFace, shot } from '../core/shot';
import { useCase } from '../missions/caseStore';
import { holds } from '../missions/engine';
import { usePadNavigation } from './usePadNavigation';

/** How long Riya says nothing. */
const SILENCE_MS = 6000;

/** The camera holds on somebody's face, and nobody speaks. */
function Silence({ person, name }: { person: string; name: string }) {
  const dispatch = useCase((s) => s.dispatch);
  useEffect(() => {
    shot.current = onFace(person, () => 0.75);
    const id = setTimeout(() => dispatch({ type: 'wait' }), SILENCE_MS);
    return () => {
      clearTimeout(id);
      shot.current = null;
    };
  }, [person, dispatch]);
  return <div className="overlay silence" role="dialog" aria-modal="true" aria-label={`Saying nothing to ${name}`} />;
}

export function TalkPanel({ onClose }: { onClose: () => void }) {
  const { content, state, dispatch } = useCase();
  const [choosing, setChoosing] = useState(false);
  /** The statement that Riya is answering with silence. */
  /** The statement that Riya has pushed at, which did not work. */
  const [pushed, setPushed] = useState<string | null>(null);
  const [silent, setSilent] = useState<string | null>(null);
  usePadNavigation(() => (choosing ? setChoosing(false) : onClose()));
  const { talk } = state;
  if (!content || !talk) return null;
  const person = content.characters[talk.person]!;

  if (talk.kind === 'dialogue') {
    const node = content.dialogues[person.dialogue!]!.nodes[talk.node]!;
    return (
      <Box name={node.speaker} role={person.role} text={node.text}>
        {node.choices.map((choice, i) =>
          holds(state, choice.when) ? (
            <button key={`${talk.node}-${i}`} autoFocus={i === 0} onClick={() => dispatch({ type: 'choose', choice: i })}>
              {choice.text}
            </button>
          ) : null,
        )}
      </Box>
    );
  }

  const suspect = state.suspects[talk.person]!;
  const statement = person.interrogation!.statements[talk.statement]!;
  if (silent === statement.id && talk.reply === null) return <Silence person={person.id} name={person.name} />;
  // Nobody runs out of patience in a case without a lawyer, so there is nothing to measure.
  const meters = person.interrogation!.lawyer && (
    <div className="meters">
      <Meter label="Nammakam" value={suspect.trust} />
      <Meter label="Othidi" value={suspect.pressure} />
    </div>
  );

  if (talk.reply !== null) {
    return (
      <Box name={person.name} role={person.role} text={talk.reply} extra={meters}>
        <button key="continue" className="primary" autoFocus onClick={() => dispatch({ type: 'continue' })}>
          Munduku
        </button>
      </Box>
    );
  }

  const evidence = [
    ...state.deductions.map((id) => ({ id, name: content.deductions[id]!.title })),
    ...state.clues.map((id) => ({ id, name: content.clues[id]!.name })),
  ];
  return (
    <Box name={person.name} role={person.role} text={statement.text} extra={meters}>
      {choosing ? (
        <>
          {evidence.map((e, i) => (
            <button
              key={e.id}
              autoFocus={i === 0}
              onClick={() => {
                setChoosing(false);
                dispatch({ type: 'show', evidence: e.id });
              }}
            >
              {e.name}
            </button>
          ))}
          <button onClick={() => setChoosing(false)}>Venakki</button>
        </>
      ) : (
        <>
          <button key="believe" autoFocus onClick={() => dispatch({ type: 'believe' })}>
            Nammu
          </button>
          <button key="press" onClick={() => (setPushed(statement.id), dispatch({ type: 'press' }))}>
            Gattiga adugu
          </button>
          {statement.silence && (
            <button key="wait" className={pushed === statement.id ? 'primary' : undefined} onClick={() => setSilent(statement.id)}>
              Emi matladaku
            </button>
          )}
          <button key="show" disabled={evidence.length === 0} onClick={() => setChoosing(true)}>
            Evidence chupinchu
          </button>
          <button key="leave" className="quiet" onClick={onClose}>
            Ikkada aapu
          </button>
        </>
      )}
    </Box>
  );
}

export function Box(props: { name: string; role: string; text: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="overlay talk" role="dialog" aria-modal="true" aria-label={`Talking to ${props.name}`}>
      <div className="speech">
        <div className="who">
          <div>
            <h2>{props.name}</h2>
            <p>{props.role}</p>
          </div>
          {props.extra}
        </div>
        <p className="line" lang="te-Latn" aria-live="polite">
          {props.text}
        </p>
        <div className="row" lang="te-Latn">{props.children}</div>
      </div>
    </div>
  );
}

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <label>
      <span>
        {label} {value}
      </span>
      <meter min={0} max={100} value={value} />
    </label>
  );
}
