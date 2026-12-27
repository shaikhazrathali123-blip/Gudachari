import { z } from 'zod';
import type { Line } from '@/content/schema';
import type { Doubt, Outcome } from '@/game/missions/caseState';
import { englishFor } from './english';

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
  /** What somebody asks when the wrong person is named, so that the player can think again. Without one, the case ends. */
  doubts?: Record<string, Line>;
  endings: Record<'solved' | 'weak' | 'wrong', Ending>;
}

const lund = (text: string): Line => ({ speaker: 'Constable Bhavani Naidu', text });

const SOLUTIONS: Record<string, Solution> = {
  'm01-ninth-line': {
    culprit: 'nora',
    // Who drew the lines, what the water did, whose code, and her voice.
    proof: ['nine-lines', 'gauge-roll', 'gate-record', 'recorder'],
    doubts: {
      walt: lund('Raatrantha radio lo unnaru, madam. Gate ela theristharu?'),
      mina: lund('23:10 ki desk daggara unnaru, madam. Editor choosaru.'),
      otto: lund('Athani daggara engineer code ledu, madam.'),
    },
    endings: {
      solved: {
        title: 'Case closed',
        text: [
          'Nirmala Devi is charged with the murder of Kiran Murthy. In nineteen years she never once printed a wrong tide table, except the one she laid across his eyes.',
          "Paidi Raju tells the court whom he rang that night. The Courier prints Kiran's story. The picture is his.",
        ].join('\n\n'),
        last: [
          { flag: 'mina-truth', text: 'On the jetty, Meena rubs out the nine lines with her sleeve.' },
          { flag: 'mina-lied', text: 'Meena thanks Riya. Riya does not answer.' },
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
        text: 'The ledger gives the reason, the ticket puts her at the harbour and the key locks the door behind her. Leela Kumari is charged with the murder of Mahesh Dasari.',
      },
      weak: {
        title: 'Not enough',
        text: 'It was her, and you both know it. But nobody can explain the locked door, and by evening Leela Kumari walks free.',
      },
      wrong: {
        title: 'The wrong man',
        text: 'Prasad Babu is charged with murder over sixty pounds. Two streets away, someone buys a new bottle of green ink.',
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
  /** True when the charge has already been made, as at the end of the credits. Nobody questions it any more. */
  final: z.boolean().default(false),
});

const solutionOf = (mission: string) => (Object.hasOwn(SOLUTIONS, mission) ? SOLUTIONS[mission] : undefined);

function endingOf(mission: string, verdict: keyof Solution['endings'], flags: string[]): Outcome {
  const { title, text, last } = solutionOf(mission)!.endings[verdict];
  const picture = last?.find((l) => flags.includes(l.flag));
  return { verdict, title, text: picture ? `${text}\n\n${picture.text}` : text };
}

/** What somebody asks before a wrong charge is made, if anybody does. */
export const doubt = (mission: string, suspect: string): Doubt | null => {
  const doubts = solutionOf(mission)?.doubts;
  const line = doubts && Object.hasOwn(doubts, suspect) ? doubts[suspect] : undefined;
  return line ? { ...line, english: englishFor([line.text]) } : null;
};

/** Returns null when the mission has no solution. */
export function judge({ mission, suspect, clues, flags = [] }: z.input<typeof accusationSchema>): Outcome | null {
  const solution = solutionOf(mission);
  if (!solution) return null;
  const verdict =
    suspect !== solution.culprit ? 'wrong' : solution.proof.every((id) => clues.includes(id)) ? 'solved' : 'weak';
  return endingOf(mission, verdict, flags);
}

export const isCulprit = (mission: string, suspect: string): boolean => solutionOf(mission)?.culprit === suspect;
