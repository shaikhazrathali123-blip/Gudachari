/** How the photograph of the nine lines lies over the tide staff. Everything is measured in gaps between the staff's marks. */

export const MARKS = 14;
export const NINE = 9;
const MIDDLE = 5;

export interface Laid {
  /** Where the middle line lies, counted in marks from the bottom of the staff. */
  at: number;
  /** Gap between two lines, compared with the gap between two marks. */
  scale: number;
}

export const START: Laid = { at: 7.45, scale: 0.8 };
const LIMITS = { at: [3, 12], scale: [0.6, 1.5] } as const;
const CLOSE = { at: 0.22, scale: 0.05, line: 0.17 } as const;

const clamp = (v: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, v));

/** Every fifth mark is longer, and so is the fifth line. */
export const isLong = (n: number) => n % 5 === 0;

/** The photograph after it has been moved. When it is close to the one kind of place where it fits, it is pulled there. */
export function lay({ at, scale }: Laid): Laid & { fits: boolean } {
  const next = { at: clamp(at, LIMITS.at), scale: clamp(scale, LIMITS.scale) };
  const long = Math.round(next.at / 5) * 5;
  const room = long - (MIDDLE - 1) >= 1 && long + (NINE - MIDDLE) <= MARKS;
  if (room && Math.abs(next.at - long) < CLOSE.at && Math.abs(next.scale - 1) < CLOSE.scale) return { at: long, scale: 1, fits: true };
  return { ...next, fits: false };
}

/** For each line from the top: does it lie on a mark, and is that mark as long as the line? */
export function lineStates({ at, scale }: Laid): ('off' | 'wrong' | 'on')[] {
  return Array.from({ length: NINE }, (_, i) => {
    const line = i + 1;
    const place = at + (MIDDLE - line) * scale;
    const mark = Math.round(place);
    if (Math.abs(place - mark) > CLOSE.line || mark < 1 || mark > MARKS) return 'off';
    return isLong(mark) === isLong(line) ? 'on' : 'wrong';
  });
}
