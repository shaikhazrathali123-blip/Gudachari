'use client';

import { useState } from 'react';
import { useCase } from '../missions/caseStore';
import { holds } from '../missions/engine';
import { usePadNavigation } from './usePadNavigation';

export function TalkPanel({ onClose }: { onClose: () => void }) {
  const { content, state, dispatch } = useCase();
  const [choosing, setChoosing] = useState(false);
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
  const meters = (
    <div className="meters">
      <Meter label="Trust" value={suspect.trust} />
      <Meter label="Pressure" value={suspect.pressure} />
    </div>
  );

  if (talk.reply !== null) {
    return (
      <Box name={person.name} role={person.role} text={talk.reply} extra={meters}>
        <button key="continue" className="primary" autoFocus onClick={() => dispatch({ type: 'continue' })}>
          Continue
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
          <button onClick={() => setChoosing(false)}>Back</button>
        </>
      ) : (
        <>
          <button key="believe" autoFocus onClick={() => dispatch({ type: 'believe' })}>
            Believe
          </button>
          <button key="press" onClick={() => dispatch({ type: 'press' })}>
            Press
          </button>
          <button key="show" disabled={evidence.length === 0} onClick={() => setChoosing(true)}>
            Show evidence
          </button>
          <button key="leave" className="quiet" onClick={onClose}>
            Stop here
          </button>
        </>
      )}
    </Box>
  );
}

function Box(props: { name: string; role: string; text: string; extra?: React.ReactNode; children: React.ReactNode }) {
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
        <p className="line" aria-live="polite">
          {props.text}
        </p>
        <div className="row">{props.children}</div>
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
