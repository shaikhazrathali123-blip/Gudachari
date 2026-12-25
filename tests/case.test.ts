import { describe, expect, it } from 'vitest';
import { CASES } from '@/content';
import { type CaseState, newCaseState } from '@/game/missions/caseState';
import { type CaseEvent, currentObjective, reduce, type TickWorld } from '@/game/missions/engine';
import { judge } from '@/server/accuse';

const dead = CASES['t01-dead-air']!;
const training = CASES['t02-training']!;

function player(content = dead) {
  let s = newCaseState();
  const at = (x: number, z: number, y = 0, people: TickWorld['people'] = {}, dt = 0.1): CaseEvent => ({
    type: 'tick', dt, world: { player: { x, y, z }, people },
  });
  return {
    get s() { return s; },
    get now() { return currentObjective(content, s)?.id; },
    get reply() { return s.talk?.kind === 'question' ? s.talk.reply : undefined; },
    set(state: CaseState) { s = state; },
    do(...events: CaseEvent[]) { for (const e of events) s = reduce(content, s, e); },
    at,
    stay(seconds: number, x: number, z: number, y = 0, people: TickWorld['people'] = {}) {
      for (let i = 0; i < Math.round(seconds * 10); i++) s = reduce(content, s, at(x, z, y, people));
    },
  };
}

const collect = (clue: string): CaseEvent => ({ type: 'collect', clue });
const detail = (clue: string): CaseEvent => ({ type: 'detail', clue });
const link = (a: string, b: string): CaseEvent => ({ type: 'link', a, b });
const show = (evidence: string): CaseEvent => ({ type: 'show', evidence });
const go: CaseEvent = { type: 'continue' };

function atPiet() {
  const p = player();
  p.do(p.at(16, -9), collect('radio'), collect('ledger'), detail('radio'));
  expect(p.now).toBe('ask-piet');
  p.do({ type: 'talk', person: 'piet' }, { type: 'choose', choice: 1 });
  return p;
}

function atLena() {
  const p = atPiet();
  p.do({ type: 'press' }, go, { type: 'leave' }, collect('ticket'), detail('ticket'), collect('key'), detail('key'));
  p.do(link('ticket', 'ledger'));
  expect(p.now).toBe('ask-lena');
  p.do({ type: 'talk', person: 'lena' }, { type: 'choose', choice: 0 });
  return p;
}

const accuse = (p: ReturnType<typeof player>, suspect: string) => {
  const outcome = judge({ mission: 't01-dead-air', suspect, clues: p.s.clues })!;
  p.do({ type: 'outcome', outcome });
  return p.s.outcome?.verdict;
};

describe('playing Dead Air', () => {
  it('can be solved by careful play', () => {
    const p = atLena();
    p.do({ type: 'believe' }, go, show('green-ink'));
    expect(p.reply).toContain('my ticket');
    expect(p.reply).toContain('the radio was in my hands');
    expect(p.s.flags).toContain('lena-admits');
    p.do(go, { type: 'believe' }, go);
    expect(p.s.suspects.lena).toMatchObject({ trust: 70, pressure: 60, finished: true });
    p.do(link('radio', 'ledger'));
    expect(p.s.pending).toEqual(['radio', 'ledger']);
    p.do(link('key', 'radio'));
    expect(p.s.deductions).toEqual(['green-ink', 'motive']);
    expect(p.now).toBe('accuse');
    expect(accuse(p, 'lena')).toBe('solved');
    expect(p.now).toBeUndefined();
  });

  it('continues when the player believes everything, and lets them ask again', () => {
    const p = atPiet();
    p.do({ type: 'believe' }, go, { type: 'believe' }, go);
    expect(p.now).toBe('ask-piet');
    expect(p.s.thought.text).toContain('left something out');
    p.do({ type: 'talk', person: 'piet' }, { type: 'choose', choice: 1 });
    expect(p.s.talk).toMatchObject({ statement: 0 });
    p.do({ type: 'press' });
    expect(p.now).toBe('trail');
  });

  it('continues when every suspect asks for a lawyer', () => {
    const p = atPiet();
    p.do(show('radio'), go, show('ledger'));
    expect(p.s.suspects.piet).toMatchObject({ trust: 0, lawyer: true });
    expect(p.now).toBe('trail');
    p.do(go, { type: 'talk', person: 'piet' });
    expect(p.reply).toContain('lawyer');

    p.do(go, collect('ticket'), detail('ticket'), link('ticket', 'ledger'));
    p.do({ type: 'talk', person: 'lena' }, { type: 'choose', choice: 0 });
    p.do(show('radio'), go, show('radio'), go, show('radio'));
    expect(p.s.suspects.lena?.lawyer).toBe(true);
    expect(p.now).toBe('accuse');
    expect(accuse(p, 'lena')).toBe('weak');
  });

  it('allows accusing the wrong person', () => {
    const p = atLena();
    p.do({ type: 'believe' }, go, { type: 'believe' }, go, { type: 'believe' }, go);
    expect(accuse(p, 'piet')).toBe('wrong');
  });

  it('ignores an accusation made too early', () => {
    const p = atPiet();
    expect(accuse(p, 'lena')).toBeUndefined();
  });

  it('counts clues found early', () => {
    const p = player();
    p.do(collect('radio'), collect('ledger'), detail('radio'));
    expect(p.now).toBe('enter');
    p.do(p.at(16, -9));
    expect(p.now).toBe('ask-piet');
  });

  it('hides clues until their conditions are met', () => {
    const p = player();
    p.do(collect('ticket'));
    expect(p.s.clues).toEqual([]);
  });
});

describe('interrogation', () => {
  it('pressing fails on a calm person and keeps the same question', () => {
    const p = atLena();
    p.do({ type: 'press' });
    expect(p.s.suspects.lena?.trust).toBe(50);
    p.do(go);
    expect(p.s.talk).toMatchObject({ statement: 0, reply: null });
  });
  it('close evidence costs nothing, wrong evidence costs trust', () => {
    const p = atLena();
    p.do({ type: 'believe' }, go, show('ticket'));
    expect(p.s.suspects.lena?.trust).toBe(65);
    p.do(go, show('radio'));
    expect(p.s.suspects.lena?.trust).toBe(40);
  });
  it('cannot use evidence the player does not have, or answer twice', () => {
    const p = atPiet();
    const before = p.s;
    p.do(show('key'));
    expect(p.s).toEqual(before);
    p.do({ type: 'press' }, { type: 'press' });
    expect(p.s.suspects.piet?.pressure).toBe(50);
  });
});

describe('evidence board', () => {
  it('asks for a closer look when a detail is missing', () => {
    const p = atPiet();
    p.do({ type: 'press' }, collect('ticket'), link('ticket', 'ledger'));
    expect(p.s.deductions).toEqual([]);
    expect(p.s.wrongLinks).toBe(0);
    expect(p.s.thought.text).toContain('tram ticket');
  });
  it('offers a hint only after three wrong tries', () => {
    const p = atPiet();
    p.do({ type: 'press' }, collect('ticket'), detail('ticket'));
    const ask = () => { const n = p.s.thought.n; p.do({ type: 'hint' }); return p.s.thought.n > n; };
    p.do(link('ticket', 'radio'), link('ticket', 'radio'));
    expect(ask()).toBe(false);
    p.do(link('ticket', 'radio'));
    expect(ask()).toBe(true);
    expect(p.s.thought.text).toContain('same unusual ink');
  });
  it('needs clues the player holds', () => {
    const p = player();
    p.do(link('ticket', 'ledger'));
    expect(p.s.deductions).toEqual([]);
  });
});

describe('training: tail, timer and escape', () => {
  const holt = (x: number, z: number, arrived = false) => ({ holt: { x, z, arrived } });

  it('can be completed', () => {
    const p = player(training);
    p.stay(3, 14, 14, 0, holt(6, 14));
    p.stay(1, -18, 15, 0, holt(-25, 15, true));
    expect(p.now).toBe('race');
    p.stay(2, 0, 0);
    expect(p.s.run.elapsed).toBe(0);
    p.stay(1, -25, 15);
    p.stay(10, 0, 0);
    p.do(p.at(4, -11, 0));
    expect(p.now).toBe('race');
    p.do(p.at(4, -11, 2.2));
    expect(p.now).toBe('escape');
    p.stay(4, 4, 10);
    p.stay(1, 4, 0);
    p.stay(4.5, 4, 10);
    expect(p.now).toBe('escape');
    p.stay(1, 4, 10);
    expect(p.s.outcome?.verdict).toBe('complete');
  });

  it.each([['close', 1], ['far', 40]])('fails and restarts the tail when too %s', (_, distance) => {
    const p = player(training);
    p.stay(1, 14, 14, 0, holt(6, 14));
    p.stay(3.5, 6 + distance, 14, 0, holt(6, 14));
    expect(p.s.run.attempts).toBe(0);
    p.stay(1, 6 + distance, 14, 0, holt(6, 14));
    expect(p.s.run.attempts).toBe(1);
    expect(p.now).toBe('tail');
  });

  it('fails and restarts the race when time runs out', () => {
    const p = player(training);
    p.set({ ...newCaseState(), objective: 1 });
    p.stay(1, -25, 15);
    p.stay(25, 0, 0);
    expect(p.s.run).toMatchObject({ attempts: 1, engaged: false, elapsed: 0 });
  });
});

it('never changes the state it is given', () => {
  const p = atPiet();
  const before = structuredClone(p.s);
  reduce(dead, p.s, { type: 'press' });
  reduce(dead, p.s, link('radio', 'ledger'));
  expect(p.s).toEqual(before);
});

it('moves on when a suspect confesses, even if the player stops asking there', () => {
  const p = atLena();
  p.do({ type: 'believe' }, go, show('green-ink'));
  expect(p.s.suspects.lena?.cracked).toBe(true);
  p.do({ type: 'leave' }, p.at(24, -2));
  expect(p.now).toBe('accuse');
});
