import { z } from 'zod';

/** The shape of every content file. Missions are data: nothing here knows about a specific case. */

/** Everyone made by blender/people. The names match the files. */
export const PEOPLE = ['rhea', 'nora', 'walt', 'lund', 'officer', 'mina', 'otto', 'ilan'] as const;
export type PersonModel = (typeof PEOPLE)[number];

const id = z.string().regex(/^[a-z0-9-]+$/);
const vec3 = z.tuple([z.number(), z.number(), z.number()]);

export const conditionSchema = z.object({
  /** `profile` holds while that word is chosen in the profile. */
  type: z.enum(['flag', 'clue', 'detail', 'deduction', 'profile']),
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
const lineSchema = z.object({ speaker: z.string(), text: z.string() });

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
  /** False when a prop already shows it, such as a page on someone's face. */
  drawn: z.boolean().default(true),
  /** The clue is only in the world while these hold. */
  when: conditions,
  /** What Rhea says when she has it. */
  thought: z.string().optional(),
  /** Has to be photographed, by getting all of it into the picture. */
  photograph: z.boolean().default(false),
  /** A second fact, found by turning this side of the object towards the camera, or with the hands. */
  detail: z
    .object({
      facing: vec3.default([0, 0, 1]),
      text: z.string(),
      /** Cannot be found before these hold. */
      when: conditions,
      /** Found by doing something instead of looking. `watch` is turning back its hands. */
      puzzle: z.enum(['watch']).optional(),
      /** What Rhea says when she finds it. */
      thought: z.string().optional(),
      /** Too small to notice until the player looks this close. 1 is the normal distance. */
      zoom: z.number().max(2.4).default(0),
    })
    .optional(),
});

export const deductionSchema = z.object({
  id,
  title: z.string(),
  text: z.string(),
  /** Empty when a spot proves it, not the board. */
  links: z.array(id).max(3).refine((l) => l.length !== 1, 'One clue cannot be joined to nothing').default([]),
  /** Hidden details that must be found first. */
  details: z.array(id).default([]),
  hint: z.string().default(''),
  /** What Rhea says when she proves it. Otherwise the title. */
  thought: z.string().optional(),
});

const statementSchema = z.object({
  id,
  text: z.string(),
  /** Only said while these hold. */
  when: conditions,
  believe: z.string(),
  press: z.object({ text: z.string(), effects }),
  /** Present when the statement is a lie. Any one item in `with` breaks it. */
  expose: z.object({ with: z.array(id).min(1), text: z.string(), effects }).optional(),
  /** What comes out when Rhea says nothing and waits. `next` is a place in the person's dialogue to go on from. */
  silence: z.object({ text: z.string(), effects, next: id.optional() }).optional(),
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
  /** Without this, nothing the player does costs trust, and the person never stops talking. */
  lawyer: z.object({ text: z.string(), effects }).optional(),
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
  /** A detailed model from public/assets/models/people. Without one, the person is drawn simply from `colours` and `hair`. */
  model: z.enum(PEOPLE).optional(),
  /** The person is only here while these hold. */
  when: conditions,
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
  /** Other ways to begin. The first one that holds is used instead of `start`. */
  openings: z.array(z.object({ when: z.array(conditionSchema).min(1), node: id })).default([]),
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
  /** Somebody speaks, and the player decides. An option with `credits` plays the mission's credits first. */
  z.object({
    ...base,
    type: z.literal('choice'),
    lines: z.array(lineSchema).min(1),
    options: z.array(z.object({ text: z.string(), effects, credits: z.boolean().default(false) })).min(2),
  }),
  /** Get back in the car and leave. */
  z.object({ ...base, type: z.literal('depart') }),
  /** Never ends. For exploring freely. */
  z.object({ ...base, type: z.literal('roam') }),
]);

/** A place where something is worked out with the hands. */
const spotSchema = z.object({
  id,
  puzzle: z.enum(['night', 'match', 'watch']),
  position: vec3,
  /** The prompt, as in "Turn back the watch". */
  action: z.string(),
  when: conditions,
  /** The deduction it proves. */
  proves: id.optional(),
  /** The clue that is worked on here. Rhea gets it now if she missed it. */
  clue: id.optional(),
  /** Holding Focus nearby also starts it. */
  focus: z.boolean().default(false),
});

/** What a ghost acts out for each answer when the night is rebuilt. */
export const GHOST_SCENES = ['fall', 'sea', 'wall', 'climb', 'boat', 'winch', 'run', 'slump', 'stay', 'whole'] as const;
export type GhostScene = (typeof GHOST_SCENES)[number];

const nightSchema = z.object({
  questions: z
    .array(
      z.object({
        id,
        text: z.string(),
        choices: z.array(z.object({ text: z.string(), scene: z.enum(GHOST_SCENES), right: z.boolean().default(false), /** Said after watching. */ after: lineSchema.optional() })).min(2),
      }),
    )
    .min(1),
  /** Said when the whole night has played. */
  last: lineSchema,
});

/** Someone helps when the player gets nowhere: first where to look, then what to do. */
const helpSchema = z.object({
  /** Given inside this hands-on scene, not while walking about. */
  in: z.enum(['photo', 'match', 'watch', 'night']).optional(),
  speaker: z.string(), when: conditions, nudge: z.string(), plainly: z.string(),
});

/** Part of the profile: one thing about the kind of person who did this. */
const profileSlotSchema = z.object({
  id,
  label: z.string(),
  options: z
    .array(
      z.object({
        id,
        text: z.string(),
        when: conditions,
        /** Once these hold, the word breaks and can no longer be chosen. */
        broken: z.array(conditionSchema).optional(),
      }),
    )
    .min(2),
  /** The word somebody put in the player's head, and how. */
  planted: z.object({ option: id, speaker: z.string(), quote: z.string(), /** Shown instead of the word, for something every player believed. */ fact: z.string().optional() }),
});

export const missionSchema = z.object({
  id,
  title: z.string(),
  level: levelIdSchema.default('test-area'),
  /** Listed under practice instead of the story. */
  practice: z.boolean().default(false),
  intro: z.string(),
  /** Heard on a black screen before anything is seen. A line without `text` is only sound. */
  opening: z
    .array(
      z.object({
        speaker: z.string().optional(),
        text: z.string().optional(),
        seconds: z.number().positive(),
        sound: z.enum(['drip', 'intercom', 'gate', 'flood', 'silence', 'rain']).optional(),
      }),
    )
    .default([]),
  /** Spoken in order, with subtitles. A line with `when` waits for it, and so do the lines after it. */
  radio: z
    .array(lineSchema.extend({ seconds: z.number().positive(), when: conditions, /** Said beside Rhea, not over the radio. */ inPerson: z.boolean().default(false) }))
    .default([]),
  zones: z.record(id, zoneSchema),
  clues: z.array(id),
  deductions: z.array(id),
  characters: z.array(id),
  suspects: z.array(id),
  /** Asked when naming a suspect. */
  question: z.string().default('Who did it?'),
  /** Things that cannot be examined. One with `when` is only there while that holds. */
  props: z.array(z.object({ model: z.string(), position: vec3, rotation: z.number().default(0), when: conditions })).default([]),
  objectives: z.array(objectiveSchema).min(1),
  /** Things worth doing that never block the mission. Shown while `when` holds, ticked off as `done` comes true. */
  extras: z.array(z.object({ text: z.string(), when: conditions, done: z.array(conditionSchema).min(1) })).default([]),
  spots: z.array(spotSchema).default([]),
  night: nightSchema.optional(),
  /** The first one that holds is used. */
  help: z.array(helpSchema).default([]),
  /** Naming the wrong person is answered with a question, not the end. */
  secondChances: z.boolean().default(false),
  /** Shown on the board while `when` holds, so the player always knows what is missing. */
  gaps: z.array(z.object({ text: z.string(), when: z.array(conditionSchema).min(1) })).default([]),
  /** The board asks what kind of person did this, from the moment `when` holds. */
  profile: z.object({ question: z.string(), note: z.string().optional(), when: conditions, slots: z.array(profileSlotSchema).min(1), last: z.string() }).optional(),
  /** Where everyone was. The board shows `before`, and turns to `after` once `flips` holds. */
  alibis: z
    .object({
      when: conditions,
      flips: z.array(conditionSchema).min(1),
      before: z.string(),
      after: z.string(),
      people: z.array(z.object({ person: id, before: z.string(), after: z.string(), safeBefore: z.boolean(), safeAfter: z.boolean() })).min(1),
    })
    .optional(),
  /** Played after a choice with `credits`. Near the end the player may take the choice back. */
  credits: z
    .object({
      /** Charged when the credits run to the end. */
      suspect: id,
      seconds: z.number().positive(),
      /** The camera drifts from the first place to the second until the prompt appears. */
      shot: z.object({ from: vec3, to: vec3, lookFrom: vec3, lookTo: vec3 }),
      lines: z.array(lineSchema.extend({ at: z.number(), seconds: z.number().positive() })),
      roll: z.array(z.object({ title: z.string(), names: z.array(z.string()).min(1) })),
      /** Seconds into the credits when the prompt appears. */
      prompt: z.object({ at: z.number(), text: z.string() }),
      /** What Rhea says, and where she stands, when she takes it back. */
      back: z.object({ text: z.string(), position: vec3, facing: z.number() }),
    })
    .optional(),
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
export type Spot = z.infer<typeof spotSchema>;
export type Help = z.infer<typeof helpSchema>;
export type Zone = z.infer<typeof zoneSchema>;
export type Line = z.infer<typeof lineSchema>;
