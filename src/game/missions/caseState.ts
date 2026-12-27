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
  answers: z.record(z.string(), z.enum(['believed', 'pressed', 'exposed', 'waited'])),
});

export const outcomeSchema = z.object({
  verdict: z.enum(['solved', 'weak', 'wrong', 'complete']),
  title: z.string(),
  text: z.string(),
});

export const lineSchema = z.object({ speaker: z.string(), text: z.string() });

/** English for lines the server sent, by what was said. */
const englishSchema = z.record(z.string(), z.string()).default({});

/** A question asked before a wrong charge is made. */
export const doubtSchema = lineSchema.extend({ english: englishSchema });

/** One step of facing the killer. The server sends each step only when the one before is done. */
export const faceoffStepSchema = z.object({
  /** Which step this is, for the answer. */
  step: z.number().int().min(0),
  /** `proof` is a lie to break with one clue. `reply` is a choice of words. `play` is a recording to start. */
  kind: z.enum(['proof', 'reply', 'play']),
  /** Who says the text, when it is not the person being faced. */
  speaker: z.string().optional(),
  /** The clues to choose from. */
  cards: z.array(z.string()),
  text: z.string(),
  replies: z.array(z.string()),
  /** From 0 to 1: how close the camera stands. */
  close: z.number().min(0).max(1),
});

export const faceoffSchema = z.object({
  person: z.string(),
  /** Shown as the objective. */
  objective: z.string(),
  /** Where the person waits. */
  position: z.tuple([z.number(), z.number(), z.number()]),
  facing: z.number(),
  now: faceoffStepSchema,
  /** Wrong choices so far. */
  wrong: z.number().int().min(0),
  /** Lines still to be read before the player may answer. */
  said: z.array(lineSchema),
  /** Covers every line in `now` and `said`. */
  english: englishSchema,
  /** Decided, and shown once everything has been read. */
  outcome: outcomeSchema.nullable(),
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
  /** The word chosen for each part of the profile. */
  profile: z.record(z.string(), z.string()),
  /** Every word that was ever chosen. */
  believed: ids,
  /** True while the credits of a choice are playing. */
  credits: z.boolean(),
  faceoff: faceoffSchema.nullable(),
  /** How many lines of the radio briefing have been heard. */
  radio: z.number().int(),
  /** The latest thing Riya thought. `n` changes even when the same words repeat. */
  thought: z.object({ n: z.number().int(), text: z.string() }),
  outcome: outcomeSchema.nullable(),
});

export type CaseState = z.infer<typeof caseStateSchema>;
export type SuspectState = z.infer<typeof suspectSchema>;
export type Outcome = z.infer<typeof outcomeSchema>;
export type Faceoff = z.infer<typeof faceoffSchema>;
export type Doubt = z.infer<typeof doubtSchema>;
export type FaceoffStep = z.infer<typeof faceoffStepSchema>;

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
    profile: {},
    believed: [],
    credits: false,
    faceoff: null,
    radio: 0,
    thought: { n: 0, text: '' },
    outcome: null,
  };
}
