'use client';

import { useGame } from '../core/store';
import { useCase } from '../missions/caseStore';
import { currentObjective } from '../missions/engine';

/** What interacting would do now, in words. */
export function useTargetLabel(): string | null {
  const target = useGame((s) => s.target);
  const content = useCase((s) => s.content);
  const driving = useGame((s) => s.driving);
  const leaving = useCase((s) => s.content !== null && currentObjective(s.content, s.state)?.type === 'depart');
  if (!target || !content) return null;
  if (target.kind === 'car') return driving ? 'Get out' : leaving ? 'Get in and leave' : 'Get in the car';
  if (target.kind === 'person') return `Talk to ${content.characters[target.id]?.name}`;
  const clue = content.clues[target.id];
  return clue ? `${clue.action} the ${clue.name.toLowerCase()}` : null;
}
