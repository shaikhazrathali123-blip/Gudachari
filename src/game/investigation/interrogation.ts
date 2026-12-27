import type { CaseContent } from '@/content';
import type { Character, Interrogation, Statement } from '@/content/schema';
import type { CaseState, SuspectState } from '../missions/caseState';
import { applyEffects, goToNode, holds, think } from '../missions/engine';

const TRUST = { believe: 5, wait: 5, failedPress: -10, wrongEvidence: -25 };
const PRESSURE = { press: 20, expose: 40 };

const clamp = (v: number) => Math.min(100, Math.max(0, v));

/** The person's current state, or how they start. Does not store anything. */
export function suspectOf(c: CaseContent, s: CaseState, person: string): SuspectState {
  const start = c.characters[person]?.interrogation;
  return (
    s.suspects[person] ?? {
      trust: start?.trust ?? 50,
      pressure: start?.pressure ?? 0,
      lawyer: false,
      cracked: false,
      finished: false,
      answers: {},
    }
  );
}

/** True when a statement can be made now and still has something to give. */
const isOpen = (s: CaseState, person: Character, suspect: SuspectState, st: Statement) => holds(s, st.when) && !settled(person, suspect, st);

/** True when there is nothing left to learn from a statement. */
function settled(person: Character, suspect: SuspectState, st: Statement): boolean {
  const answer = suspect.answers[st.id];
  if (st.silence) return answer === 'waited';
  if (st.expose) return answer === 'exposed';
  if (st.press.effects.length > 0 && person.nature === 'nervous') return answer === 'pressed';
  return answer !== undefined;
}

export function startQuestions(c: CaseContent, s: CaseState, person: string): void {
  const character = c.characters[person]!;
  const data = character.interrogation;
  if (!data) return;
  const suspect = (s.suspects[person] = suspectOf(c, s, person));
  const first = data.statements.findIndex((st) => isOpen(s, character, suspect, st));
  const over = suspect.lawyer && data.lawyer ? data.lawyer.text : first < 0 ? data.nothingMore : null;
  s.talk = { kind: 'question', person, statement: Math.max(0, first), reply: over, then: over ? 'end' : 'stay' };
}

/** The question being asked, if the player may answer it now. */
function open(c: CaseContent, s: CaseState) {
  if (s.talk?.kind !== 'question' || s.talk.reply !== null) return null;
  const character = c.characters[s.talk.person]!;
  const data = character.interrogation!;
  return { talk: s.talk, character, data, suspect: s.suspects[s.talk.person]!, statement: data.statements[s.talk.statement]! };
}

export function believe(c: CaseContent, s: CaseState): void {
  const q = open(c, s);
  if (!q) return;
  q.suspect.answers[q.statement.id] = 'believed';
  q.suspect.trust = clamp(q.suspect.trust + TRUST.believe);
  q.talk.reply = q.statement.believe;
  q.talk.then = 'next';
}

/** Says nothing, and lets the other person fill the silence. */
export function wait(c: CaseContent, s: CaseState): void {
  const q = open(c, s);
  if (!q?.statement.silence) return;
  q.suspect.answers[q.statement.id] = 'waited';
  q.suspect.trust = clamp(q.suspect.trust + TRUST.wait);
  applyEffects(s, q.statement.silence.effects);
  q.talk.reply = q.statement.silence.text;
  q.talk.then = 'next';
}

/** Pressing works on nervous people and annoys calm ones. */
export function press(c: CaseContent, s: CaseState): void {
  const q = open(c, s);
  if (!q) return;
  if (q.character.nature === 'nervous') {
    q.suspect.answers[q.statement.id] = 'pressed';
    applyEffects(s, q.statement.press.effects);
    q.talk.reply = q.statement.press.text;
    q.talk.then = 'next';
    raisePressure(s, q.data, q.suspect, PRESSURE.press);
  } else {
    q.talk.reply = q.data.unmoved;
    q.talk.then = 'stay';
    loseTrust(s, q.data, q.suspect, TRUST.failedPress);
  }
}

export function show(c: CaseContent, s: CaseState, evidence: string): void {
  const q = open(c, s);
  if (!q || !(s.clues.includes(evidence) || s.deductions.includes(evidence))) return;
  if (q.statement.expose?.with.includes(evidence)) {
    q.suspect.answers[q.statement.id] = 'exposed';
    applyEffects(s, q.statement.expose.effects);
    q.talk.reply = q.statement.expose.text;
    q.talk.then = 'next';
    raisePressure(s, q.data, q.suspect, PRESSURE.expose);
    return;
  }
  q.talk.then = 'stay';
  const close = q.statement.replies[evidence];
  if (close) {
    q.talk.reply = close;
    return;
  }
  q.talk.reply = q.data.wrongEvidence;
  loseTrust(s, q.data, q.suspect, TRUST.wrongEvidence);
}

/** After reading a reply: same statement again, the next one, or the end. */
export function carryOn(c: CaseContent, s: CaseState): void {
  if (s.talk?.kind !== 'question' || s.talk.reply === null) return;
  const { person, statement, then } = s.talk;
  if (then === 'end') {
    s.talk = null;
    return;
  }
  s.talk.reply = null;
  if (then === 'stay') return;

  const character = c.characters[person]!;
  const { statements } = character.interrogation!;
  const suspect = s.suspects[person]!;
  const last = statements[statement]!;
  if (last.silence?.next && suspect.answers[last.id] === 'waited') return goToNode(c, s, person, last.silence.next);
  const next = statements.findIndex((st, i) => i > statement && isOpen(s, character, suspect, st));
  if (next >= 0) {
    s.talk = { kind: 'question', person, statement: next, reply: null, then: 'stay' };
    return;
  }
  suspect.finished = true;
  s.talk = null;
  if (statements.some((st) => isOpen(s, character, suspect, st))) {
    think(s, `${character.name} left something out. I can ask again.`);
  }
}

function raisePressure(s: CaseState, data: Interrogation, suspect: SuspectState, amount: number): void {
  suspect.pressure = clamp(suspect.pressure + amount);
  if (!data.crack || suspect.cracked || suspect.pressure < data.crack.at) return;
  suspect.cracked = true;
  applyEffects(s, data.crack.effects);
  if (s.talk?.kind === 'question') s.talk.reply += ` ${data.crack.text}`;
}

function loseTrust(s: CaseState, data: Interrogation, suspect: SuspectState, amount: number): void {
  if (!data.lawyer) return;
  suspect.trust = clamp(suspect.trust + amount);
  if (suspect.trust > 0) return;
  suspect.lawyer = true;
  applyEffects(s, data.lawyer.effects);
  if (s.talk?.kind === 'question') {
    s.talk.reply = data.lawyer.text;
    s.talk.then = 'end';
  }
}
