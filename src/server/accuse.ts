import { z } from 'zod';
import type { Outcome } from '@/game/missions/caseState';

/** The solutions. This folder is only used by backend routes, so none of it reaches the browser. */

interface Solution {
  culprit: string;
  /** Clues needed for a conviction. */
  proof: string[];
  endings: Record<'solved' | 'weak' | 'wrong', { title: string; text: string }>;
}

const SOLUTIONS: Record<string, Solution> = {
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
});

/** Returns null when the mission has no solution. */
export function judge({ mission, suspect, clues }: z.infer<typeof accusationSchema>): Outcome | null {
  const solution = Object.hasOwn(SOLUTIONS, mission) ? SOLUTIONS[mission] : undefined;
  if (!solution) return null;
  const verdict =
    suspect !== solution.culprit ? 'wrong' : solution.proof.every((id) => clues.includes(id)) ? 'solved' : 'weak';
  return { verdict, ...solution.endings[verdict] };
}
