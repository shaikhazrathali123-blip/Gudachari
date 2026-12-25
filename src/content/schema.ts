import { z } from 'zod';

/** The shape of every content file. Missions are data: nothing here knows about a specific case. */

const id = z.string().regex(/^[a-z0-9-]+$/);
const vec3 = z.tuple([z.number(), z.number(), z.number()]);

export const conditionSchema = z.object({
  type: z.enum(['flag', 'clue', 'detail', 'deduction']),
  id,
  /** True means the condition must NOT hold. */
  not: z.boolean().optional(),
});

export const effectSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('setFlag'), id }),
  z.object({ type: z.literal('giveClue'), id }),
]);

export const levelIdSchema = z.enum(['test-area', 'pier-9', 'city']);
export type LevelId = z.infer<typeof levelIdSchema>;

const conditions = z.array(conditionSchema).default([]);
const effects = z.array(effectSchema).default([]);

export const clueSchema = z.object({
  id,
  name: z.string(),
  kind: z.enum(['physical', 'document', 'photo', 'statement', 'lab']),
  model: z.string(),
  text: z.string(),
  position: vec3.optional(),
  /** Starts the prompt, as in "Pick up the ticket". */
  action: z.string().default('Pick up'),
  /** Stays where it is after being examined, for things Rhea cannot take. */
  stays: z.boolean().default(false),
  /** The clue is only in the world while these hold. */
  when: conditions,
  /** A second fact, found by turning this side of the object towards the camera. */
  detail: z.object({ facing: vec3, text: z.string() }).optional(),
});

export const deductionSchema = z.object({
  id,
  title: z.string(),
  text: z.string(),
  links: z.array(id).min(2).max(3),
  /** Hidden details that must be found first. */
  details: z.array(id).default([]),
  hint: z.string(),
});

const statementSchema = z.object({
  id,
  text: z.string(),
  believe: z.string(),
  press: z.object({ text: z.string(), effects }),
  /** Present when the statement is a lie. Any one item in `with` breaks it. */
  expose: z.object({ with: z.array(id).min(1), text: z.string(), effects }).optional(),
  /** Answers to evidence that is close but not enough. These cost no trust. */
  replies: z.record(id, z.string()).default({}),
});

export const interrogationSchema = z.object({
  statements: z.array(statementSchema).min(1),
  trust: z.number().min(1).max(100),
  pressure: z.number().min(0).max(100),
  /** What a calm person says when pressed. */
  unmoved: z.string(),
  wrongEvidence: z.string(),
  nothingMore: z.string(),
  lawyer: z.object({ text: z.string(), effects }),
  /** Happens once, when pressure reaches `at`. */
  crack: z.object({ at: z.number().min(1).max(100), text: z.string(), effects }).optional(),
});

export const characterSchema = z.object({
  id,
  name: z.string(),
  role: z.string(),
  nature: z.enum(['calm', 'nervous']),
  colours: z.object({ coat: z.string(), trousers: z.string(), skin: z.string(), hair: z.string() }),
  hair: z.enum(['short', 'tied', 'bob', 'beanie', 'cap']).default('short'),
  position: vec3,
  /** Direction faced, in radians. 0 faces north. */
  facing: z.number(),
  dialogue: id.optional(),
  interrogation: interrogationSchema.optional(),
  /** Ground route walked while being tailed. */
  path: z.array(z.tuple([z.number(), z.number()])).optional(),
});

export const dialogueSchema = z.object({
  id,
  start: id,
  nodes: z.record(
    id,
    z.object({
      speaker: z.string(),
      text: z.string(),
      effects,
      choices: z
        .array(
          z.object({
            text: z.string(),
            when: conditions,
            effects,
            next: id.optional(),
            /** Starts questioning the person this dialogue belongs to. */
            question: z.boolean().optional(),
          }),
        )
        .min(1),
    }),
  ),
});

const zoneSchema = z.object({ x: z.number(), z: z.number(), radius: z.number().positive(), minY: z.number().optional() });
const base = { id, text: z.string(), effects };

export const objectiveSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('reach'), target: id }),
  z.object({ ...base, type: z.literal('talk'), target: id, until: conditions }),
  z.object({ ...base, type: z.literal('collect'), required: z.array(id).min(1), optional: z.array(id).default([]) }),
  z.object({ ...base, type: z.literal('inspect'), target: id }),
  z.object({ ...base, type: z.literal('deduction'), target: id }),
  /** Stay between min and max metres until the person arrives. `grace` is how long a mistake is forgiven. */
  z.object({ ...base, type: z.literal('tail'), target: id, min: z.number(), max: z.number(), grace: z.number() }),
  /** Stay outside the zone for this many seconds in a row. */
  z.object({ ...base, type: z.literal('escape'), zone: id, seconds: z.number() }),
  /** The clock starts in `from` and must be beaten to `target`. */
  z.object({ ...base, type: z.literal('timer'), from: id, target: id, seconds: z.number() }),
  z.object({ ...base, type: z.literal('accuse') }),
  /** Get back in the car and leave. */
  z.object({ ...base, type: z.literal('depart') }),
  /** Never ends. For exploring freely. */
  z.object({ ...base, type: z.literal('roam') }),
]);

export const missionSchema = z.object({
  id,
  title: z.string(),
  level: levelIdSchema.default('test-area'),
  /** Listed under practice instead of the story. */
  practice: z.boolean().default(false),
  intro: z.string(),
  /** Spoken over the radio from the start, with subtitles. */
  radio: z.array(z.object({ speaker: z.string(), text: z.string(), seconds: z.number().positive() })).default([]),
  zones: z.record(id, zoneSchema),
  clues: z.array(id),
  deductions: z.array(id),
  characters: z.array(id),
  suspects: z.array(id),
  /** Asked when naming a suspect. */
  question: z.string().default('Who did it?'),
  props: z.array(z.object({ model: z.string(), position: vec3, rotation: z.number().default(0) })).default([]),
  objectives: z.array(objectiveSchema).min(1),
  /** Things worth doing that never block the mission. Shown while `when` holds, ticked off as `done` comes true. */
  extras: z.array(z.object({ text: z.string(), when: conditions, done: z.array(conditionSchema).min(1) })).default([]),
  /** Shown at the end when the mission has no accusation. */
  ending: z.object({ title: z.string(), text: z.string() }).optional(),
  /** The new place this mission puts on the city map. */
  next: z.object({ district: z.string(), place: z.string(), address: z.string() }).optional(),
});

export type Condition = z.infer<typeof conditionSchema>;
export type Effect = z.infer<typeof effectSchema>;
export type Clue = z.infer<typeof clueSchema>;
export type Deduction = z.infer<typeof deductionSchema>;
export type Character = z.infer<typeof characterSchema>;
export type Interrogation = z.infer<typeof interrogationSchema>;
export type Statement = Interrogation['statements'][number];
export type Dialogue = z.infer<typeof dialogueSchema>;
export type Objective = z.infer<typeof objectiveSchema>;
export type Mission = z.infer<typeof missionSchema>;
export type Zone = z.infer<typeof zoneSchema>;
