import { z } from 'zod';
import type { Outcome } from '@/game/missions/caseState';

/** The solutions. This folder is only used by backend routes, so none of it reaches the browser. */

interface Ending {
  title: string;
  text: string;
  /** The last picture. The first one whose flag is set is added to the text. */
  last?: { flag: string; text: string }[];
}

interface Solution {
  culprit: string;
  /** Clues needed for a conviction. */
  proof: string[];
  endings: Record<'solved' | 'weak' | 'wrong', Ending>;
}

const SOLUTIONS: Record<string, Solution> = {
  'm01-ninth-line': {
    culprit: 'nora',
    // Who drew the lines, what the water did, whose code, and her voice.
    proof: ['nine-lines', 'gauge-roll', 'gate-record', 'recorder'],
    endings: {
      solved: {
        title: 'Case closed',
        text: [
          'Nora Strand is charged with the murder of Ilan Mercer. In nineteen years she never once printed a wrong tide table, except the one she laid across his eyes.',
          "Otto Pell tells the court whom he rang that night. The Courier prints Ilan's story. The picture is his.",
        ].join('\n\n'),
        last: [
          { flag: 'mina-truth', text: 'On the pier, Mina rubs out the nine lines with her sleeve.' },
          { flag: 'mina-lied', text: 'Mina thanks Rhea. Rhea does not answer.' },
        ],
      },
      weak: {
        title: 'Not enough',
        text: 'It was her, and you both know it. But she stopped talking, and there was a hole in the case. She thanks you for your time and takes both cups with her.',
      },
      wrong: {
        title: 'The wrong person',
        text: 'The charge falls apart within the week. By then the lines have washed off the wall. Nobody remembers that one of them was longer.',
      },
    },
  },
  't01-dead-air': {
    culprit: 'lena',
    proof: ['ledger', 'ticket', 'key'],
    endings: {
      solved: {
        title: 'Case closed',
        text: 'The ledger gives the reason, the ticket puts her at the harbour and the key locks the door behind her. Lena Orsk is charged with the murder of Marek Dunn.',
      },
      weak: {
        title: 'Not enough',
        text: 'It was her, and you both know it. But nobody can explain the locked door, and by evening Lena Orsk walks free.',
      },
      wrong: {
        title: 'The wrong man',
        text: 'Piet Vane is charged with murder over sixty pounds. Two streets away, someone buys a new bottle of green ink.',
      },
    },
  },
};

export const accusationSchema = z.object({
  mission: z.string().max(64),
  suspect: z.string().max(64),
  clues: z.array(z.string().max(64)).max(100),
  /** What the player chose along the way. It never decides the verdict. */
  flags: z.array(z.string().max(64)).max(200).default([]),
});

const solutionOf = (mission: string) => (Object.hasOwn(SOLUTIONS, mission) ? SOLUTIONS[mission] : undefined);

export function endingOf(mission: string, verdict: keyof Solution['endings'], flags: string[]): Outcome {
  const { title, text, last } = solutionOf(mission)!.endings[verdict];
  const picture = last?.find((l) => flags.includes(l.flag));
  return { verdict, title, text: picture ? `${text}\n\n${picture.text}` : text };
}

/** Returns null when the mission has no solution. */
export function judge({ mission, suspect, clues, flags = [] }: z.input<typeof accusationSchema>): Outcome | null {
  const solution = solutionOf(mission);
  if (!solution) return null;
  const verdict =
    suspect !== solution.culprit ? 'wrong' : solution.proof.every((id) => clues.includes(id)) ? 'solved' : 'weak';
  return endingOf(mission, verdict, flags);
}

export const isCulprit = (mission: string, suspect: string): boolean => solutionOf(mission)?.culprit === suspect;
