import type { CaseContent } from '@/content';
import { LEVELS } from '../world/levels';
import { type CaseState, newCaseState } from './caseState';
import { addTo, applyEffects, cluesInWorld, holds, nightFlag, spotsNow } from './engine';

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
    for (const id of [d.start, ...d.openings.map((o) => o.node)]) known('node', id, d.nodes, `dialogue ${d.id}`);
    for (const n of Object.values(d.nodes)) {
      for (const ch of n.choices) if (ch.next) known('node', ch.next, d.nodes, `dialogue ${d.id}`);
    }
  }
  for (const p of Object.values(c.characters)) {
    for (const st of p.interrogation?.statements ?? []) {
      if (st.silence?.next) known('node', st.silence.next, c.dialogues[p.dialogue ?? '']?.nodes ?? {}, `${p.id}, statement ${st.id}`);
    }
  }
  for (const d of Object.values(c.deductions)) {
    if (d.links.length === 0 && !mission.spots.some((x) => x.proves === d.id)) problems.push(`deduction ${d.id}: nothing proves it`);
  }
  for (const x of mission.spots) {
    if (x.proves) known('deduction', x.proves, c.deductions, `spot ${x.id}`);
    if (x.clue) known('clue', x.clue, c.clues, `spot ${x.id}`);
    if (x.puzzle === 'night' && !mission.night) problems.push(`spot ${x.id}: there is no night to rebuild`);
    if (x.puzzle === 'watch' && !x.clue) problems.push(`spot ${x.id}: there is no watch`);
  }
  for (const q of mission.night?.questions ?? []) {
    if (q.choices.filter((x) => x.right).length !== 1) problems.push(`night ${q.id}: needs one right answer`);
  }
  for (const a of mission.alibis?.people ?? []) known('character', a.person, c.characters, 'alibis');
  for (const slot of mission.profile?.slots ?? []) {
    if (!slot.options.some((o) => o.id === slot.planted.option)) problems.push(`profile ${slot.id}: unknown option "${slot.planted.option}"`);
    if (slot.options.every((o) => o.when.length > 0 || o.broken)) problems.push(`profile ${slot.id}: nothing can always be chosen`);
  }
  if (mission.credits) known('character', mission.credits.suspect, c.characters, 'credits');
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
      case 'choice':
        if (o.options.some((x) => x.credits) && !mission.credits) problems.push(`${where}: there are no credits to play`);
        for (const option of o.options) applyEffects(s, option.effects);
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
    if (!holds(s, e.when.filter((x) => !x.not))) problems.push(`extra "${e.text}" is never shown`);
  }
  // Some gaps are only for players whose suspects stopped talking.
  for (const p of Object.values(c.characters)) applyEffects(s, p.interrogation?.lawyer?.effects ?? []);
  for (const g of mission.gaps) {
    if (!holds(s, g.when.filter((x) => !x.not))) problems.push(`gap "${g.text}" is never shown`);
    if (g.when.every((x) => !x.not)) problems.push(`gap "${g.text}" can never be filled`);
  }
  for (const h of mission.help) if (!holds(s, h.when.filter((x) => !x.not))) problems.push(`help "${h.nudge}" is never given`);
  for (const r of mission.radio) if (!holds(s, r.when.filter((x) => !x.not))) problems.push(`radio "${r.text}" is never heard`);
  if (!mission.ending && !mission.objectives.some((o) => o.type === 'accuse' || o.type === 'roam')) problems.push('the mission has no ending');
  return problems;
}

/** Repeats until nothing new turns up. A "not" condition counts as possible, because it was true once, and so does any word in the profile. */
function learnEverything(c: CaseContent, s: CaseState): void {
  const possible = (conditions: Parameters<typeof holds>[1]) => holds(s, conditions.filter((x) => !x.not && x.type !== 'profile'));
  const size = () => s.clues.length + s.details.length + s.deductions.length + s.flags.length;
  for (let before = -1; before !== size(); ) {
    before = size();
    for (const id of cluesInWorld(c, s)) addTo(s.clues, id);
    for (const spot of spotsNow(c, s)) if (spot.clue) addTo(s.clues, spot.clue);
    for (const id of s.clues) {
      const detail = c.clues[id]?.detail;
      if (detail && possible(detail.when)) addTo(s.details, id);
    }
    for (const spot of spotsNow(c, s)) {
      if (spot.puzzle === 'night') for (const q of c.mission.night!.questions) addTo(s.flags, nightFlag(q.id));
      if (spot.proves) addTo(s.deductions, spot.proves);
    }
    for (const d of Object.values(c.deductions)) {
      if (d.links.length > 0 && d.links.every((x) => s.clues.includes(x)) && d.details.every((x) => s.details.includes(x))) addTo(s.deductions, d.id);
    }
    for (const p of Object.values(c.characters)) {
      const talk = p.dialogue && c.dialogues[p.dialogue];
      if (!talk || !possible(p.when)) continue;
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
      for (const o of talk.openings) if (possible(o.when)) visit(o.node);
      if (!canQuestion || !p.interrogation) continue;
      for (const st of p.interrogation.statements.filter((x) => possible(x.when))) {
        if (st.silence) {
          applyEffects(s, st.silence.effects);
          if (st.silence.next) visit(st.silence.next);
        }
        if (p.nature === 'nervous') applyEffects(s, st.press.effects);
        if (st.expose?.with.some((x) => s.clues.includes(x) || s.deductions.includes(x))) applyEffects(s, st.expose.effects);
      }
    }
  }
}
