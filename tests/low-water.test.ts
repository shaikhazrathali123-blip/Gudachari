import { describe, expect, it } from 'vitest';
import { CASES } from '@/content';
import { type CaseState, newCaseState } from '@/game/missions/caseState';
import { type CaseEvent, currentObjective, holds, reduce } from '@/game/missions/engine';

const c = CASES['m01-low-water']!;
const at = (x: number, z: number): CaseEvent => ({ type: 'tick', dt: 0.1, world: { player: { x, y: 0, z }, people: {} } });
const play = (...events: CaseEvent[]): CaseState => events.reduce((s, e) => reduce(c, s, e), newCaseState());
const now = (s: CaseState) => currentObjective(c, s)?.id;

const arrive = at(0, 25);
const walt: CaseEvent[] = [{ type: 'talk', person: 'walt' }, { type: 'leave' }];
const nora: CaseEvent[] = [{ type: 'talk', person: 'nora' }, { type: 'choose', choice: 0 }, { type: 'leave' }];
const take = (clue: string): CaseEvent => ({ type: 'collect', clue });

describe('Low Water', () => {
  it('needs only the press card', () => {
    const s = play(arrive, ...walt, take('press-card'), ...nora, { type: 'depart' });
    expect(s.outcome).toMatchObject({ verdict: 'complete', title: 'Low Water' });
    expect(s.clues).toEqual(['press-card', 'tide-table']);
  });

  it('goes step by step, and getting in the car early does not end it', () => {
    const steps: CaseEvent[][] = [[arrive], walt, [take('press-card')], nora];
    let s = newCaseState();
    const seen = [now(s)];
    for (const step of steps) {
      for (const e of [...step, { type: 'depart' } as const].slice(0, step === nora ? step.length : undefined)) s = reduce(c, s, e);
      expect(s.outcome).toBeNull();
      seen.push(now(s));
    }
    expect(seen).toEqual(['drive', 'fisherman', 'search', 'nora', 'leave']);
  });

  it('can be done in any order', () => {
    const s = play(arrive, ...nora, take('press-card'), ...walt);
    expect(now(s)).toBe('leave');
  });

  it('gives the tide table with 00:30, says nothing against it, and only as evidence', () => {
    const table = c.clues['tide-table']!;
    expect(table.text).toContain('00:30');
    expect(table.detail).toBeUndefined();
    expect(JSON.stringify(c)).not.toMatch(/suspicious|\blie[sd]?\b|fake|23:50/i);
    const before = play(arrive, ...nora.slice(0, 1));
    const after = reduce(c, before, { type: 'choose', choice: 0 });
    expect(after.clues).toContain('tide-table');
    expect(after.flags).toEqual(before.flags);
    expect(after.thought).toEqual(before.thought);
  });

  it('counts the optional goals', () => {
    let s = play(arrive, ...walt, ...['press-card', 'watch', 'notebook', 'knuckles', 'concrete-dust'].map(take));
    const done = () => c.mission.extras.map((e) => holds(s, e.when) && holds(s, e.done));
    expect(done()).toEqual([true, false, false]);
    s = reduce(c, s, { type: 'detail', clue: 'watch' });
    s = reduce(c, s, { type: 'link', a: 'concrete-dust', b: 'knuckles' });
    expect(s.deductions).toEqual(['not-the-pier']);
    expect(done()).toEqual([true, true, true]);
  });

  it('plays the radio once', () => {
    const lines = c.mission.radio.length;
    const s = play(...Array.from({ length: lines + 3 }, (): CaseEvent => ({ type: 'radio' })));
    expect(s.radio).toBe(lines);
  });
});
