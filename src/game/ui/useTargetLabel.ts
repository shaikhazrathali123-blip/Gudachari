'use client';

import { session } from '../core/session';
import { inWords } from '../investigation/board';
import { useGame } from '../core/store';
import { VEHICLE_NAMES } from '../vehicles/specs';
import { useCase } from '../missions/caseStore';
import { currentObjective } from '../missions/engine';

/** What interacting would do now, in words. */
export function useTargetLabel(): string | null {
  const target = useGame((s) => s.target);
  const content = useCase((s) => s.content);
  const driving = useGame((s) => s.driving);
  const leaving = useCase((s) => s.content !== null && currentObjective(s.content, s.state)?.type === 'depart');
  if (!target || !content) return null;
  if (target.kind === 'car') {
    const kind = session.vehicles.get(target.id)?.kind;
    // With only one to choose from, "the car" is clearer.
    const name = session.vehicles.size > 1 && kind ? VEHICLE_NAMES[kind] : 'car';
    return driving ? 'Get out' : leaving ? 'Get in and leave' : `Get in the ${name}`;
  }
  if (target.kind === 'person') return `Talk to ${content.characters[target.id]?.name}`;
  if (target.kind === 'spot') return content.mission.spots.find((s) => s.id === target.id)?.action ?? null;
  const clue = content.clues[target.id];
  return clue ? `${clue.action} ${inWords(clue.name)}` : null;
}
