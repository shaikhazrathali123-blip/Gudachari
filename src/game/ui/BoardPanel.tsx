'use client';

import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { TRIES_BEFORE_HINT, inWords } from '../investigation/board';
import { useCase } from '../missions/caseStore';
import { FLAGS, currentObjective, holds } from '../missions/engine';
import type { Doubt } from '../missions/caseState';
import { accuse } from '../missions/verdict';
import { Alibis, Profile, Recall } from './Theory';
import { type Subject, useCasePhotos } from './CasePhotos';
import { usePadNavigation } from './usePadNavigation';
import { useSay } from './useSay';

interface Point {
  x: number;
  y: number;
}

/** Where a card starts before the player moves it. Positions are the card's pin, from 0 to 1. */
function defaultPlace(index: number, total: number, tall: boolean): Point {
  const crowded = total > ROOMY;
  const columns = crowded && !tall ? 5 : 3;
  const column = index % columns;
  const row = Math.floor(index / columns);
  if (!crowded) return { x: 0.18 + column * 0.32, y: 0.06 + row * 0.47 + (column === 1 ? 0.05 : 0) };
  const stagger = column % 2 ? 0.03 : 0;
  // The rows move closer together when there are too many to fit.
  const step = Math.min(tall ? 0.19 : 0.32, 0.94 / Math.ceil(total / columns));
  return tall ? { x: 0.18 + column * 0.32, y: 0.035 + row * step } : { x: 0.11 + column * 0.195, y: 0.04 + row * step + stagger };
}

/** More cards than this, and they are drawn smaller. */
const ROOMY = 6;
/** More than this, and only their names are shown. */
const PACKED = 15;

const percent = (v: number) => `${v * 100}%`;

export function BoardPanel({ onClose, onInspect }: { onClose: () => void; onInspect: (clue: string) => void }) {
  const { content, state, dispatch } = useCase();
  const { say } = useSay();
  const board = useRef<HTMLDivElement>(null);
  /** The card a string is being tied from. */
  const [from, setFrom] = useState<string | null>(null);
  const [loose, setLoose] = useState<Point | null>(null);
  const [moving, setMoving] = useState<({ id: string } & Point) | null>(null);
  /** Where on the card the pointer took hold. */
  const hold = useRef<Point>({ x: 0, y: 0 });
  /** Set between pressing a pin and the click that ends that same press. */
  const picked = useRef(false);
  const [openedAt] = useState(state.thought.n);
  const [tall] = useState(() => window.innerHeight > window.innerWidth);
  usePadNavigation(() => (from ? setFrom(null) : onClose()));

  const toBoard = (e: { clientX: number; clientY: number }): Point => {
    const r = board.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  // While a string is held, follow the pointer and tie it to the card it is dropped on.
  const dragging = loose !== null;
  useEffect(() => {
    if (!dragging || !from) return;
    const abort = new AbortController();
    const { signal } = abort;
    window.addEventListener('pointermove', (e) => setLoose(toBoard(e)), { signal });
    window.addEventListener(
      'pointerup',
      (e) => {
        const card = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-card]')?.dataset.card;
        setLoose(null);
        if (card !== from) picked.current = false;
        // Letting go on the same pin leaves the string in hand, so a second click can tie it.
        if (card === from) return;
        setFrom(null);
        if (card) dispatch({ type: 'link', a: from, b: card });
      },
      { signal },
    );
    return () => abort.abort();
  }, [dragging, from, dispatch]);

  const accusing = content ? currentObjective(content, state)?.type === 'accuse' && !state.faceoff : false;
  // Only people Riya has met, so the board never gives away who is still to come.
  const people = content ? (accusing ? content.mission.suspects : state.talked).map((id) => content.characters[id]!) : [];
  const { photo, booth } = useCasePhotos([
    ...state.clues.flatMap((id): Subject[] => (content?.clues[id] ? [{ key: id, clue: content.clues[id] }] : [])),
    ...people.map((person): Subject => ({ key: `person-${person.id}`, person })),
  ]);

  if (!content) return null;

  // Decided by the whole case, so cards do not jump to new places when one more is found.
  const crowded = content.mission.clues.length > ROOMY;
  const place = (id: string): Point =>
    moving?.id === id ? moving : (state.cards[id] ?? defaultPlace(state.clues.indexOf(id), content.mission.clues.length, tall));

  const usePin = (id: string) => {
    if (from === null) return setFrom(id);
    setFrom(null);
    if (from !== id) dispatch({ type: 'link', a: from, b: id });
  };

  const grab = (e: ReactPointerEvent<HTMLElement>, id: string) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture(e.pointerId);
    const pointer = toBoard(e);
    const at = place(id);
    hold.current = { x: at.x - pointer.x, y: at.y - pointer.y };
    setMoving({ id, ...at });
  };
  const drag = (e: ReactPointerEvent<HTMLElement>) => {
    if (!moving) return;
    const pointer = toBoard(e);
    setMoving({
      id: moving.id,
      x: Math.min(0.9, Math.max(0.1, pointer.x + hold.current.x)),
      y: Math.min(0.85, Math.max(0.03, pointer.y + hold.current.y)),
    });
  };
  const drop = () => {
    if (moving) dispatch({ type: 'moveCard', clue: moving.id, x: moving.x, y: moving.y });
    setMoving(null);
  };

  const pairs = (ids: string[]) => ids.slice(1).map((id, i) => [ids[i]!, id] as const);
  const solved = state.deductions.map((id) => content.deductions[id]!);
  const gaps = content.mission.gaps.filter((g) => holds(state, g.when));
  // Before naming anybody, Riya hears again where her first ideas came from.
  if (accusing && content.mission.profile && !state.flags.includes(FLAGS.recalled)) return <Recall />;

  return (
    <div className={`overlay solid board-screen${crowded ? ' many' : ''}`} role="dialog" aria-modal="true" aria-label="Evidence board">
      <header>
        <h2>{content.mission.title}</h2>
        <p>
          {from
            ? `Now choose the clue that belongs with ${inWords(content.clues[from]!.name)}.`
            : 'Drag from a pin to another card to tie a string. Drag a card to move it.'}
        </p>
        <button autoFocus onClick={onClose}>
          Close
        </button>
      </header>

      <div className={`board${crowded ? ' crowded' : ''}${content.mission.clues.length > PACKED ? ' packed' : ''}`} ref={board}>
        <svg aria-hidden>
          {solved.flatMap((d, i) =>
            pairs(d.links).map(([a, b]) => (
              <String key={`${d.id}-${a}-${b}`} a={place(a)} b={place(b)} kind="solved" number={i + 1} />
            )),
          )}
          {pairs(state.pending).map(([a, b]) => (
            <String key={`pending-${a}-${b}`} a={place(a)} b={place(b)} kind="pending" />
          ))}
          {from && loose && <String a={place(from)} b={loose} kind="pending" />}
        </svg>
        {state.clues.length === 0 && <p className="empty">Nothing here yet. Clues you find are pinned to this board.</p>}
        {state.clues.map((id, i) => {
          const clue = content.clues[id]!;
          const p = place(id);
          return (
            <article
              key={id}
              data-card={id}
              className="card"
              style={{ left: percent(p.x), top: percent(p.y) }}
              onPointerDown={(e) => grab(e, id)}
              onPointerMove={drag}
              onPointerUp={drop}
              onPointerCancel={drop}
            >
              <button
                className={from === id ? 'pin held' : 'pin'}
                aria-label={`Tie string to ${clue.name}`}
                aria-pressed={from === id}
                onPointerDown={(e) => {
                  if (e.button !== 0 || from !== null) return;
                  picked.current = true;
                  setFrom(id);
                  setLoose(toBoard(e));
                }}
                onClick={() => {
                  // Pressing the mouse already picked this pin up. Keyboards and gamepads only send a click.
                  if (!picked.current) usePin(id);
                  picked.current = false;
                }}
              />
              <div className="photo">
                {photo(id) && <img src={photo(id)} alt="" draggable={false} />}
                <span className="exhibit">{i + 1}</span>
                <button onClick={() => onInspect(id)} aria-label={`Look at ${clue.name} again`}>
                  Look again
                </button>
              </div>
              <h3>{clue.name}</h3>
              <p>{say(clue.text)}</p>
              {state.details.includes(id) && clue.detail && <p className="found">{clue.detail.text}</p>}
            </article>
          );
        })}
      </div>

      <aside>
        {state.thought.n > openedAt && (
          <p className="thought" aria-live="polite" key={state.thought.n}>
            {say(state.thought.text)}
          </p>
        )}
        {state.wrongLinks >= TRIES_BEFORE_HINT && <button onClick={() => dispatch({ type: 'hint' })}>Ask for a hint</button>}
        {accusing && <Accuse photo={photo} />}
        {state.faceoff && <p className="thought">{state.faceoff.objective}.</p>}
        {gaps.length > 0 && (
          <section className="gaps">
            <h3>What is missing</h3>
            <ul>
              {gaps.map((g) => (
                <li key={g.text}>{g.text}</li>
              ))}
            </ul>
          </section>
        )}
        <Profile />
        <Alibis photo={photo} />
        <h3>What I know</h3>
        {solved.length === 0 && <p>Nothing proved yet. Tie together two clues that explain each other.</p>}
        {solved.length > 0 && (
          <ol className="known">
            {solved.map((d) => (
              <li key={d.id}>
                <h4>{d.title}</h4>
                <p>{d.text}</p>
              </li>
            ))}
          </ol>
        )}
        {!accusing && people.length > 0 && (
          <>
            <h3>People</h3>
            <ul className="people">
              {people.map((person) => (
                <li key={person.id}>
                  <Portrait src={photo(`person-${person.id}`)} />
                  <span>
                    {person.name}
                    <small>{person.role}</small>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </aside>
      {booth}
    </div>
  );
}

/** The number on a string is the number of the conclusion it proves. */
function String({ a, b, kind, number }: { a: Point; b: Point; kind: string; number?: number }) {
  // Not all in the middle, where strings that cross would hide each other's numbers.
  const along = number && number % 2 === 0 ? 0.4 : 0.5;
  const x = percent(a.x + (b.x - a.x) * along);
  const y = percent(a.y + (b.y - a.y) * along);
  return (
    <>
      <line className={kind} x1={percent(a.x)} y1={percent(a.y)} x2={percent(b.x)} y2={percent(b.y)} />
      {number && (
        <>
          <circle cx={x} cy={y} r={10} />
          <text x={x} y={y} dy="0.35em">
            {number}
          </text>
        </>
      )}
    </>
  );
}

function Portrait({ src }: { src: string | undefined }) {
  return <span className="portrait">{src && <img src={src} alt="" />}</span>;
}

/** The server decides how it ends. The browser never holds the solution. */
function Accuse({ photo }: { photo: (key: string) => string | undefined }) {
  const { say, lang } = useSay();
  const { content } = useCase();
  const [chosen, setChosen] = useState<string | null>(null);
  const [doubt, setDoubt] = useState<Doubt | null>(null);
  const [status, setStatus] = useState<'idle' | 'sending' | 'failed'>('idle');
  if (!content) return null;

  const send = async () => {
    setStatus('sending');
    // When it works, this screen closes, unless somebody has a question first.
    const sent = await accuse(chosen!);
    setDoubt(sent.doubt ?? null);
    setStatus(sent.ok ? 'idle' : 'failed');
  };

  return (
    <section className="accuse">
      <h3>{content.mission.question}</h3>
      {content.mission.suspects.map((id) => (
        <label key={id}>
          <input type="radio" name="suspect" checked={chosen === id} onChange={() => (setChosen(id), setDoubt(null))} />
          <Portrait src={photo(`person-${id}`)} />
          <span>
            {content.characters[id]!.name}
            <small>{content.characters[id]!.role}</small>
          </span>
        </label>
      ))}
      <button className="primary" disabled={!chosen || status === 'sending'} onClick={() => void send()}>
        {status === 'sending' ? 'Filing the charge' : 'Accuse'}
      </button>
      {status === 'failed' && <p role="alert">The charge could not be sent. Check your connection and try again.</p>}
      {doubt && (
        <p className="radio" role="status" lang={lang}>
          <strong>{doubt.speaker}</strong> {say(doubt.text, doubt.english)}
        </p>
      )}
      {!content.mission.secondChances && <p>You cannot take this back.</p>}
    </section>
  );
}
