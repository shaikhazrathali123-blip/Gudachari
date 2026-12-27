import type { CaseContent } from '@/content';
import type { CaseState } from '../missions/caseState';
import { think } from '../missions/engine';

export const TRIES_BEFORE_HINT = 3;

const WRONG_THOUGHTS = [
  'No. Those two have nothing to say to each other.',
  "I'm forcing it. Start again.",
  'It would be neat, but it is not true.',
];

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Joins two clues with string, together with any clue already joined to either of them. */
export function link(c: CaseContent, s: CaseState, a: string, b: string): void {
  if (a === b || !s.clues.includes(a) || !s.clues.includes(b)) return;
  const joined = s.pending.includes(a) || s.pending.includes(b);
  const group = [...new Set([...(joined ? s.pending : []), a, b])];
  const deductions = Object.values(c.deductions);

  const match = deductions.find((d) => sameSet(d.links, group));
  if (match) {
    s.pending = [];
    if (s.deductions.includes(match.id)) return think(s, 'I have already worked that out.');
    const unseen = match.details.find((id) => !s.details.includes(id));
    if (unseen) return think(s, `There is something here. I should look at ${name(c, unseen)} more closely.`);
    s.deductions.push(match.id);
    s.wrongLinks = 0;
    return think(s, match.thought ?? match.title + '.');
  }

  const partOf = deductions.some((d) => !s.deductions.includes(d.id) && group.every((id) => d.links.includes(id)));
  if (partOf) {
    s.pending = group;
    return think(s, 'These belong together, but something is still missing.');
  }

  s.pending = [];
  s.wrongLinks += 1;
  think(s, WRONG_THOUGHTS[(s.wrongLinks - 1) % WRONG_THOUGHTS.length]!);
}

/** Only answers after three wrong tries, and only when asked. */
export function askHint(c: CaseContent, s: CaseState): void {
  if (s.wrongLinks < TRIES_BEFORE_HINT) return;
  const open = Object.values(c.deductions).filter((d) => d.links.length > 0 && !s.deductions.includes(d.id));
  const ready = open.find((d) => d.links.every((id) => s.clues.includes(id)));
  if (!ready) return think(s, open.length ? 'I need more evidence before this makes sense.' : 'I have worked out all I can.');
  const unseen = ready.details.find((id) => !s.details.includes(id));
  think(s, unseen ? `I should ${c.clues[unseen]!.detail!.zoom || c.clues[unseen]!.detail!.puzzle ? 'look closely at' : 'turn over'} ${name(c, unseen)}.` : ready.hint);
}

/** A clue inside a sentence: "the tide table", but "Kiran's camera". */
export const inWords = (name: string) => (/'s |^his /i.test(name) ? name.replace(/^His /, 'his ') : `the ${name.toLowerCase()}`);

const name = (c: CaseContent, clue: string) => inWords(c.clues[clue]!.name);
