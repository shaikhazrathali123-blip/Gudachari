import type { CaseContent } from '@/content';
import type { Character, Condition, Effect, Objective, Spot, Zone } from '@/content/schema';
import { askHint, link } from '../investigation/board';
import { believe, carryOn, press, show, startQuestions, suspectOf, wait } from '../investigation/interrogation';
import type { CaseState, Faceoff, Outcome } from './caseState';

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
  | { type: 'believe' | 'press' | 'wait' | 'again' | 'return' | 'recall' | 'continue' | 'leave' | 'hint' | 'depart' | 'radio' }
  | { type: 'show'; evidence: string }
  | { type: 'link'; a: string; b: string }
  | { type: 'moveCard'; clue: string; x: number; y: number }
  | { type: 'decide'; option: number }
  /** Something was worked out at a spot. */
  | { type: 'prove'; spot: string }
  /** Goes to a spot's clue, and picks it up if it was missed. */
  | { type: 'open'; spot: string }
  /** An answer about the night. */
  | { type: 'rebuild'; question: string; choice: number }
  | { type: 'profile'; slot: string; option: string }
  | { type: 'faceoff'; faceoff: Faceoff }
  | { type: 'outcome'; outcome: Outcome };

/** Flags that the rules set themselves. Content may use them. */
export const FLAGS = { recalled: 'recalled', faceoff: 'face-off' } as const;

export function addTo(list: string[], id: string): void {
  if (!list.includes(id)) list.push(id);
}

export function think(s: CaseState, text: string): void {
  s.thought = { n: s.thought.n + 1, text };
}

export function holds(s: CaseState, conditions: Condition[]): boolean {
  const lists = { flag: s.flags, clue: s.clues, detail: s.details, deduction: s.deductions, profile: Object.values(s.profile) };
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

/** Places where something can be worked out right now. */
export function spotsNow(c: CaseContent, s: CaseState): Spot[] {
  return c.mission.spots.filter((spot) => holds(s, spot.when) && !(spot.proves && s.deductions.includes(spot.proves)) && !(spot.clue && s.details.includes(spot.clue)));
}

/** Set when a question about the night has its right answer. */
export const nightFlag = (question: string) => `night-${question}`;

/** Everyone who is here now, and where. The person being faced waits in a place of their own. */
export function peopleNow(c: CaseContent, s: CaseState): Character[] {
  return Object.values(c.characters)
    .filter((p) => holds(s, p.when))
    .map((p) => (s.faceoff?.person === p.id ? { ...p, position: s.faceoff.position, facing: s.faceoff.facing } : p));
}

/** Words that can be chosen now, and words that have been proved wrong. */
export function profileWords(c: CaseContent, s: CaseState, slot: string) {
  const options = c.mission.profile?.slots.find((x) => x.id === slot)?.options.filter((o) => holds(s, o.when)) ?? [];
  const broken = options.filter((o) => o.broken && holds(s, o.broken));
  return { open: options.filter((o) => !broken.includes(o)), broken };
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
      if (c.clues[event.clue]!.thought) think(s, c.clues[event.clue]!.thought!);
      break;
    case 'detail': {
      const detail = c.clues[event.clue]?.detail;
      if (!detail || !holds(s, detail.when) || !s.clues.includes(event.clue) || s.details.includes(event.clue)) return state;
      s.details.push(event.clue);
      if (detail.thought) think(s, detail.thought);
      break;
    }
    case 'open': {
      const clue = spotsNow(c, state).find((x) => x.id === event.spot)?.clue;
      if (!clue || s.clues.includes(clue)) return state;
      s.clues.push(clue);
      break;
    }
    case 'rebuild': {
      const question = c.mission.night?.questions.find((q) => q.id === event.question);
      if (!question?.choices[event.choice]?.right) return state;
      addTo(s.flags, nightFlag(question.id));
      break;
    }
    case 'prove': {
      const spot = spotsNow(c, state).find((x) => x.id === event.spot);
      if (!spot?.proves) return state;
      if (spot.puzzle === 'night' && !c.mission.night!.questions.every((q) => s.flags.includes(nightFlag(q.id)))) return state;
      const deduction = c.deductions[spot.proves]!;
      s.deductions.push(deduction.id);
      think(s, deduction.thought ?? `${deduction.title}.`);
      break;
    }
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
    case 'wait':
      wait(c, s);
      break;
    case 'decide': {
      const o = currentObjective(c, s);
      const option = o?.type === 'choice' && !s.credits ? o.options[event.option] : undefined;
      if (!option) return state;
      applyEffects(s, option.effects);
      if (option.credits) s.credits = true;
      else completeObjective(c, s);
      break;
    }
    case 'again':
      if (!s.credits) return state;
      s.credits = false;
      completeObjective(c, s);
      think(s, c.mission.credits!.back.text);
      break;
    case 'return':
      // Only an ending that came from the credits can be taken back.
      if (s.outcome?.verdict !== 'wrong' || currentObjective(c, s)?.type !== 'choice') return state;
      s.outcome = null;
      break;
    case 'profile':
      if (!profileWords(c, s, event.slot).open.some((o) => o.id === event.option)) return state;
      s.profile[event.slot] = event.option;
      addTo(s.believed, event.option);
      break;
    case 'recall':
      addTo(s.flags, FLAGS.recalled);
      break;
    case 'faceoff':
      if (currentObjective(c, s)?.type !== 'accuse') return state;
      s.faceoff = event.faceoff;
      addTo(s.flags, FLAGS.faceoff);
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
      if (!radioLine(c, s)) return state;
      s.radio += 1;
      break;
    case 'depart':
      if (currentObjective(c, s)?.type !== 'depart') return state;
      completeObjective(c, s);
      break;
    case 'outcome':
      if (currentObjective(c, s)?.type !== 'accuse' && !s.credits) return state;
      s.outcome = event.outcome;
      // After the credits the choice stays open, so that the player can come back to it.
      if (s.credits) s.credits = false;
      else completeObjective(c, s);
      break;
  }
  advance(c, s);
  // A word that has just been proved wrong falls off, and the player must find a new one.
  for (const [slot, option] of Object.entries(s.profile)) {
    if (!profileWords(c, s, slot).open.some((o) => o.id === option)) delete s.profile[slot];
  }
  return s;
}

/** What is being said over the radio, or nearby, if anything. */
export function radioLine(c: CaseContent, s: CaseState) {
  const line = c.mission.radio[s.radio];
  return line && holds(s, line.when) ? line : undefined;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function startTalk(c: CaseContent, s: CaseState, person: string): boolean {
  const character = c.characters[person];
  const dialogue = character?.dialogue && c.dialogues[character.dialogue];
  if (!dialogue || !holds(s, character.when)) return false;
  if (character.interrogation && s.suspects[person]?.lawyer) {
    startQuestions(c, s, person);
    return true;
  }
  addTo(s.talked, person);
  goToNode(c, s, person, dialogue.openings.find((o) => holds(s, o.when))?.node ?? dialogue.start);
  return true;
}

export function goToNode(c: CaseContent, s: CaseState, person: string, node: string): void {
  s.talk = { kind: 'dialogue', person, node };
  applyEffects(s, c.dialogues[c.characters[person]!.dialogue!]!.nodes[node]!.effects);
}

function choose(c: CaseContent, s: CaseState, index: number): boolean {
  if (s.talk?.kind !== 'dialogue') return false;
  const { person, node } = s.talk;
  const dialogue = c.dialogues[c.characters[person]!.dialogue!]!;
  const choice = dialogue.nodes[node]?.choices[index];
  if (!choice || !holds(s, choice.when)) return false;
  applyEffects(s, choice.effects);
  if (choice.question) startQuestions(c, s, person);
  else if (choice.next) goToNode(c, s, person, choice.next);
  else s.talk = null;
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
