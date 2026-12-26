import { statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import places from '@/game/core/soundClips.json';

const spans = [...Object.values(places.loops), ...Object.values(places.shots).flat()].map(([from, length]) => ({ from: from!, length: length! }));

describe('the packed recordings', () => {
  it('sit one after another inside the file', () => {
    let end = places.mark;
    for (const { from, length } of spans.sort((a, b) => a.from - b.from)) {
      expect(from).toBeGreaterThan(end);
      expect(length).toBeGreaterThan(0.1);
      end = from + length;
    }
    expect(end).toBeLessThan(places.seconds);
  });

  it('match the file, which plays at 128 kilobits a second', () => {
    expect(statSync('public/assets/sounds.mp3').size / 16000).toBeCloseTo(places.seconds, 0);
  });

  it('have several takes of anything heard often', () => {
    for (const name of ['boot', 'bootRun', 'concrete', 'wet', 'tap'] as const) expect(places.shots[name].length).toBeGreaterThan(3);
  });
});
