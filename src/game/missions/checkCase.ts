import type { CaseContent } from '@/content';
import { LEVELS } from '../world/levels';
import { type CaseState, newCaseState } from './caseState';
import { addTo, applyEffects, cluesInWorld, holds } from './engine';

/**
 * Checks that a case can be finished. Collects everything the player could ever learn before each
 * objective, then reports objectives that need something out of reach, and ids that do not exist.
 */
export function findProblems(c: CaseContent): string[] {
  const problems: string[] = [];
  const { mission } = c;
  const known = (what: string, id: string, list: Record<string, unknown>, where: string) => {
    if (!(id in list)) problems.push(`${where}: unknown ${what} "${id}"`);
  };

  for (const d of Object.values(c.deductions)) {
    for (const id of [...d.links, ...d.details]) known('clue', id, c.clues, `deduction ${d.id}`);
    for (const id of d.details) if (!c.clues[id]?.detail) problems.push(`deduction ${d.id}: clue "${id}" has no detail`);
  }
  for (const id of mission.suspects) known('character', id, c.characters, 'suspects');
  for (const p of Object.values(c.characters)) {
    for (const st of p.interrogation?.statements ?? []) {
      for (const id of [...(st.expose?.with ?? []), ...Object.keys(st.replies)]) {
        known('evidence', id, { ...c.clues, ...c.deductions }, `${p.id}, statement ${st.id}`);
      }
    }
  }
  for (const d of Object.values(c.dialogues)) {
    known('node', d.start, d.nodes, `dialogue ${d.id}`);
    for (const n of Object.values(d.nodes)) {
      for (const ch of n.choices) if (ch.next) known('node', ch.next, d.nodes, `dialogue ${d.id}`);
    }
  }
  if (problems.length > 0) return problems;

  const s = newCaseState();
  for (const o of mission.objectives) {
    learnEverything(c, s);
    const where = `objective ${o.id}`;
    const needClue = (id: string) => {
      if (!s.clues.includes(id)) problems.push(`${where}: clue "${id}" cannot be reached`);
    };
    switch (o.type) {
      case 'collect':
        o.required.forEach(needClue);
        o.optional.forEach((id) => known('clue', id, c.clues, where));
        break;
      case 'inspect':
        needClue(o.target);
        break;
      case 'deduction':
        if (!s.deductions.includes(o.target)) problems.push(`${where}: deduction "${o.target}" cannot be reached`);
        break;
      case 'talk':
        known('character', o.target, c.characters, where);
        if (!holds(s, o.until)) problems.push(`${where}: "${o.target}" can never say what is needed`);
        break;
      case 'reach':
        known('zone', o.target, mission.zones, where);
        break;
      case 'timer':
        known('zone', o.from, mission.zones, where);
        known('zone', o.target, mission.zones, where);
        break;
      case 'escape':
        known('zone', o.zone, mission.zones, where);
        break;
      case 'tail':
        if (!c.characters[o.target]?.path) problems.push(`${where}: "${o.target}" has no path to walk`);
        break;
      case 'depart':
        if (LEVELS[mission.level].vehicles.length === 0) problems.push(`${where}: there is no car to leave in`);
        break;
      case 'accuse':
        if (mission.suspects.length === 0) problems.push(`${where}: there is nobody to accuse`);
        break;
    }
    applyEffects(s, o.effects);
  }
  learnEverything(c, s);
  for (const e of mission.extras) {
    if (!holds(s, e.done)) problems.push(`extra "${e.text}" can never be done`);
    if (!holds(s, e.when)) problems.push(`extra "${e.text}" is never shown`);
  }
  if (!mission.ending && !mission.objectives.some((o) => o.type === 'accuse' || o.type === 'roam')) problems.push('the mission has no ending');
  return problems;
}

/** Repeats until nothing new turns up. A "not" condition counts as possible, because it was true once. */
function learnEverything(c: CaseContent, s: CaseState): void {
  const possible = (conditions: Parameters<typeof holds>[1]) => holds(s, conditions.filter((x) => !x.not));
  const size = () => s.clues.length + s.details.length + s.deductions.length + s.flags.length;
  for (let before = -1; before !== size(); ) {
    before = size();
    for (const id of cluesInWorld(c, s)) addTo(s.clues, id);
    for (const id of s.clues) if (c.clues[id]?.detail) addTo(s.details, id);
    for (const d of Object.values(c.deductions)) {
      if (d.links.every((x) => s.clues.includes(x)) && d.details.every((x) => s.details.includes(x))) addTo(s.deductions, d.id);
    }
    for (const p of Object.values(c.characters)) {
      const talk = p.dialogue && c.dialogues[p.dialogue];
      if (!talk) continue;
      let canQuestion = false;
      const seen = new Set<string>();
      const visit = (id: string) => {
        if (seen.has(id)) return;
        seen.add(id);
        const node = talk.nodes[id]!;
        applyEffects(s, node.effects);
        for (const ch of node.choices.filter((x) => possible(x.when))) {
          applyEffects(s, ch.effects);
          canQuestion ||= Boolean(ch.question);
          if (ch.next) visit(ch.next);
        }
      };
      visit(talk.start);
      if (!canQuestion || !p.interrogation) continue;
      for (const st of p.interrogation.statements) {
        if (p.nature === 'nervous') applyEffects(s, st.press.effects);
        if (st.expose?.with.some((x) => s.clues.includes(x) || s.deductions.includes(x))) applyEffects(s, st.expose.effects);
      }
    }
  }
}
