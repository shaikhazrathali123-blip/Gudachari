import { describe, expect, it } from 'vitest';
import { type Sharpness, adjust, sharpest } from '@/game/core/resolution';

/** Plays for some seconds on a computer that needs `ms` for a full picture and `fixed` for everything else. */
function play(seconds: number, ms: number, fixed: number, cap: number, s: Sharpness = sharpest()) {
  let fps = 0;
  for (let i = 0; i < seconds; i++) {
    fps = Math.min(cap, 1000 / (fixed + ms * s.scale ** 2));
    s = adjust(s, fps, 0.5);
  }
  return { s, fps };
}

describe('Picture sharpness', () => {
  it('stays full on a fast computer', () => {
    expect(play(60, 6, 4, 60).s.scale).toBe(1);
  });

  it('gives up sharpness when that makes play smooth', () => {
    const { s, fps } = play(60, 24, 4, 60);
    expect(s.scale).toBeLessThan(0.8);
    expect(fps).toBeGreaterThanOrEqual(55);
  });

  it('keeps the picture sharp when the browser holds the rate at 30', () => {
    expect(play(60, 12, 4, 30).s.scale).toBe(1);
  });

  it('is only as sharp as a slow computer can manage at a held 30', () => {
    const { s, fps } = play(60, 40, 8, 30);
    expect(s.scale).toBeGreaterThan(0.6);
    expect(fps).toBeGreaterThan(26);
  });

  it('gets sharp again after a slow start', () => {
    let s = sharpest();
    for (let i = 0; i < 6; i++) s = adjust(s, 12, 0.5);
    expect(play(60, 12, 4, 33, s).s.scale).toBe(1);
  });

  it('aims for 60 again when the limit goes away', () => {
    const held = play(60, 12, 4, 30).s;
    expect(play(10, 12, 4, 60, held).s.goal).toBe(60);
  });

  it('stays low when a slow computer needs it', () => {
    const { s, fps } = play(60, 40, 10, 60);
    expect(s.scale).toBeLessThan(0.6);
    expect(fps).toBeGreaterThan(44);
  });
});
