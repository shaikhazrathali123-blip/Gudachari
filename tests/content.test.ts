import { describe, expect, it } from 'vitest';
import { CASES, type CaseContent } from '@/content';
import { findProblems } from '@/game/missions/checkCase';

const cases = Object.entries(CASES);

describe('every mission can be finished', () => {
  it.each(cases)('%s has no missing or unreachable parts', (_, c) => {
    expect(findProblems(c)).toEqual([]);
  });

  // Proves the check itself works, by breaking a good case in different ways.
  const broken = (change: (c: CaseContent) => void) => {
    const c = structuredClone(CASES['t01-dead-air']!);
    change(c);
    return findProblems(c).join('\n');
  };
  it('notices a required clue that can never appear', () => {
    expect(broken((c) => (c.clues.ticket!.when = [{ type: 'flag', id: 'never' }]))).toContain('clue "ticket" cannot be reached');
    expect(broken((c) => delete c.clues.radio!.position)).toContain('clue "radio" cannot be reached');
  });
  it('notices a clue that is only available after it is needed', () => {
    const problems = broken((c) => {
      c.clues.radio!.when = [{ type: 'flag', id: 'later' }];
      c.mission.objectives.at(-2)!.effects = [{ type: 'setFlag', id: 'later' }];
    });
    expect(problems).toContain('"radio" cannot be reached');
  });
  it('notices a person who cannot say what is needed', () => {
    expect(broken((c) => (c.characters.piet!.nature = 'calm'))).toContain('can never say');
  });
  it('notices a missing zone', () => {
    expect(broken((c) => (c.mission.zones = {}))).toContain('unknown zone');
  });
});
