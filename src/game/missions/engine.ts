import type { CaseContent } from '@/content';
import type { Condition, Effect, Objective, Zone } from '@/content/schema';
import { askHint, link } from '../investigation/board';
import { believe, carryOn, press, show, startQuestions, suspectOf } from '../investigation/interrogation';
import type { CaseState, Outcome } from './caseState';

export interface TickWorld {
  player: { x: number; y: number; z: number };
  people: Record<string, { x: number; z: number; arrived: boolean } | undefined>;
}

export type CaseEvent =
  | { type: 'tick'; dt: number; world: TickWorld }
  | { type: 'collect'; clue: string }
  | { type: 'detail'; clue: string }
  | { type: 'talk'; person: string }
  | { type: 'choose'; choice: number }
  | { type: 'believe' | 'press' | 'continue' | 'leave' | 'hint' | 'depart' | 'radio' }
  | { type: 'show'; evidence: string }
  | { type: 'link'; a: string; b: string }
  | { type: 'moveCard'; clue: string; x: number; y: number }
  | { type: 'outcome'; outcome: Outcome };

export function addTo(list: string[], id: string): void {
  if (!list.includes(id)) list.push(id);
}

export function think(s: CaseState, text: string): void {
  s.thought = { n: s.thought.n + 1, text };
}

export function holds(s: CaseState, conditions: Condition[]): boolean {
  const lists = { flag: s.flags, clue: s.clues, detail: s.details, deduction: s.deductions };
  return conditions.every((c) => lists[c.type].includes(c.id) !== Boolean(c.not));
}

export function applyEffects(s: CaseState, effects: Effect[]): void {
  for (const e of effects) addTo(e.type === 'setFlag' ? s.flags : s.clues, e.id);
}

export function currentObjective(c: CaseContent, s: CaseState): Objective | undefined {
  return c.mission.objectives[s.objective];
}

/** Clues lying in the world right now. */
export function cluesInWorld(c: CaseContent, s: CaseState): string[] {
  return Object.values(c.clues)
    .filter((clue) => clue.position && !s.clues.includes(clue.id) && holds(s, clue.when))
    .map((clue) => clue.id);
}

/**
 * The rules of a case. Takes a state and something that happened, and returns the new state.
 * The state passed in is never changed, and is returned as it is when nothing happened.
 */
export function reduce(c: CaseContent, state: CaseState, event: CaseEvent): CaseState {
  if (event.type === 'tick') return tick(c, state, event.dt, event.world);
  const s = structuredClone(state);
  switch (event.type) {
    case 'collect':
      if (!cluesInWorld(c, state).includes(event.clue)) return state;
      s.clues.push(event.clue);
      break;
    case 'detail':
      if (!c.clues[event.clue]?.detail || !s.clues.includes(event.clue) || s.details.includes(event.clue)) return state;
      s.details.push(event.clue);
      break;
    case 'talk':
      if (!startTalk(c, s, event.person)) return state;
      break;
    case 'choose':
      if (!choose(c, s, event.choice)) return state;
      break;
    case 'believe':
      believe(c, s);
      break;
    case 'press':
      press(c, s);
      break;
    case 'show':
      show(c, s, event.evidence);
      break;
    case 'continue':
      carryOn(c, s);
      break;
    case 'leave':
      s.talk = null;
      break;
    case 'link':
      link(c, s, event.a, event.b);
      break;
    case 'hint':
      askHint(c, s);
      break;
    case 'moveCard':
      s.cards[event.clue] = { x: clamp01(event.x), y: clamp01(event.y) };
      break;
    case 'radio':
      if (s.radio >= c.mission.radio.length) return state;
      s.radio += 1;
      break;
    case 'depart':
      if (currentObjective(c, s)?.type !== 'depart') return state;
      completeObjective(c, s);
      break;
    case 'outcome':
      if (currentObjective(c, s)?.type !== 'accuse') return state;
      s.outcome = event.outcome;
      completeObjective(c, s);
      break;
  }
  advance(c, s);
  return s;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function startTalk(c: CaseContent, s: CaseState, person: string): boolean {
  const character = c.characters[person];
  const dialogue = character?.dialogue && c.dialogues[character.dialogue];
  if (!dialogue) return false;
  if (character.interrogation && s.suspects[person]?.lawyer) {
    startQuestions(c, s, person);
    return true;
  }
  addTo(s.talked, person);
  s.talk = { kind: 'dialogue', person, node: dialogue.start };
  applyEffects(s, dialogue.nodes[dialogue.start]!.effects);
  return true;
}

function choose(c: CaseContent, s: CaseState, index: number): boolean {
  if (s.talk?.kind !== 'dialogue') return false;
  const { person, node } = s.talk;
  const dialogue = c.dialogues[c.characters[person]!.dialogue!]!;
  const choice = dialogue.nodes[node]?.choices[index];
  if (!choice || !holds(s, choice.when)) return false;
  applyEffects(s, choice.effects);
  if (choice.question) startQuestions(c, s, person);
  else if (choice.next) {
    s.talk = { kind: 'dialogue', person, node: choice.next };
    applyEffects(s, dialogue.nodes[choice.next]!.effects);
  } else s.talk = null;
  return true;
}

function completeObjective(c: CaseContent, s: CaseState): void {
  applyEffects(s, currentObjective(c, s)!.effects);
  s.objective += 1;
  s.run = { engaged: false, elapsed: 0, attempts: 0 };
  if (s.objective >= c.mission.objectives.length && !s.outcome && c.mission.ending) {
    s.outcome = { verdict: 'complete', ...c.mission.ending };
  }
}

/** Completes objectives that are already done, including ones the player did early. */
function advance(c: CaseContent, s: CaseState): void {
  for (let o = currentObjective(c, s); o && isDone(c, s, o); o = currentObjective(c, s)) completeObjective(c, s);
}

function isDone(c: CaseContent, s: CaseState, o: Objective): boolean {
  switch (o.type) {
    case 'collect':
      return o.required.every((id) => s.clues.includes(id));
    case 'inspect':
      return c.clues[o.target]?.detail ? s.details.includes(o.target) : s.clues.includes(o.target);
    case 'deduction':
      return s.deductions.includes(o.target);
    case 'talk': {
      if (o.until.length > 0) return holds(s, o.until);
      if (!c.characters[o.target]?.interrogation) return s.talked.includes(o.target);
      const suspect = suspectOf(c, s, o.target);
      return suspect.finished || suspect.lawyer || suspect.cracked;
    }
    default:
      return false; // Finished by tick() or by an accusation.
  }
}

export function inZone(zone: Zone, p: { x: number; y: number; z: number }): boolean {
  return Math.hypot(p.x - zone.x, p.z - zone.z) <= zone.radius && p.y >= (zone.minY ?? -Infinity);
}

function tick(c: CaseContent, state: CaseState, dt: number, world: TickWorld): CaseState {
  const o = currentObjective(c, state);
  if (!o) return state;
  const zone = (id: string) => c.mission.zones[id]!;
  const { engaged, elapsed } = state.run;

  const done = () => {
    const s = structuredClone(state);
    completeObjective(c, s);
    advance(c, s);
    return s;
  };
  const run = (next: Partial<CaseState['run']>): CaseState => ({ ...state, run: { ...state.run, ...next } });
  const fail = (text: string): CaseState => ({
    ...state,
    run: { engaged: false, elapsed: 0, attempts: state.run.attempts + 1 },
    thought: { n: state.thought.n + 1, text },
  });

  switch (o.type) {
    case 'reach':
      return inZone(zone(o.target), world.player) ? done() : state;

    case 'timer':
      if (!engaged) return inZone(zone(o.from), world.player) ? run({ engaged: true }) : state;
      if (inZone(zone(o.target), world.player)) return done();
      return elapsed + dt >= o.seconds
        ? fail('Too slow. I need to go back and start again.')
        : run({ elapsed: elapsed + dt });

    case 'escape':
      if (inZone(zone(o.zone), world.player)) return elapsed > 0 ? run({ elapsed: 0 }) : state;
      return elapsed + dt >= o.seconds ? done() : run({ elapsed: elapsed + dt });

    case 'tail': {
      const target = world.people[o.target];
      if (!target) return state;
      const distance = Math.hypot(world.player.x - target.x, world.player.z - target.z);
      if (!engaged) return distance <= o.max ? run({ engaged: true }) : state;
      if (distance >= o.min && distance <= o.max) {
        if (target.arrived) return done();
        return elapsed > 0 ? run({ elapsed: 0 }) : state;
      }
      if (elapsed + dt < o.grace) return run({ elapsed: elapsed + dt });
      return fail(distance < o.min ? 'Too close. I was seen.' : 'Too far back. I lost him.');
    }

    default:
      return state;
  }
}
