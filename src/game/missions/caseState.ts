import { z } from 'zod';

/** Everything that changes while playing a case. It is saved exactly as it is. */

const ids = z.array(z.string());

const talkSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('dialogue'), person: z.string(), node: z.string() }),
  z.object({
    kind: z.literal('question'),
    person: z.string(),
    /** Position in the list of statements. */
    statement: z.number().int().min(0),
    /** The person's answer, waiting for the player to continue. */
    reply: z.string().nullable(),
    then: z.enum(['stay', 'next', 'end']),
  }),
]);

const suspectSchema = z.object({
  trust: z.number().min(0).max(100),
  pressure: z.number().min(0).max(100),
  lawyer: z.boolean(),
  cracked: z.boolean(),
  finished: z.boolean(),
  answers: z.record(z.string(), z.enum(['believed', 'pressed', 'exposed'])),
});

export const outcomeSchema = z.object({
  verdict: z.enum(['solved', 'weak', 'wrong', 'complete']),
  title: z.string(),
  text: z.string(),
});

export const caseStateSchema = z.object({
  objective: z.number().int().min(0),
  /** Progress inside a timed objective. */
  run: z.object({ engaged: z.boolean(), elapsed: z.number(), attempts: z.number().int() }),
  clues: ids,
  details: ids,
  deductions: ids,
  flags: ids,
  talked: ids,
  suspects: z.record(z.string(), suspectSchema),
  talk: talkSchema.nullable(),
  /** Clues joined by string that do not make a deduction yet. */
  pending: ids,
  /** Card positions on the board, from 0 to 1. */
  cards: z.record(z.string(), z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })),
  wrongLinks: z.number().int(),
  /** How many lines of the radio briefing have been heard. */
  radio: z.number().int(),
  /** The latest thing Rhea thought. `n` changes even when the same words repeat. */
  thought: z.object({ n: z.number().int(), text: z.string() }),
  outcome: outcomeSchema.nullable(),
});

export type CaseState = z.infer<typeof caseStateSchema>;
export type SuspectState = z.infer<typeof suspectSchema>;
export type Outcome = z.infer<typeof outcomeSchema>;

export function newCaseState(): CaseState {
  return {
    objective: 0,
    run: { engaged: false, elapsed: 0, attempts: 0 },
    clues: [],
    details: [],
    deductions: [],
    flags: [],
    talked: [],
    suspects: {},
    talk: null,
    pending: [],
    cards: {},
    wrongLinks: 0,
    radio: 0,
    thought: { n: 0, text: '' },
    outcome: null,
  };
}
