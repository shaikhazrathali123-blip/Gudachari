import { z } from 'zod';
import type { Line } from '@/content/schema';
import type { Faceoff, FaceoffStep, Outcome } from '@/game/missions/caseState';
import { endingOf, isCulprit, judge } from './accuse';

/**
 * Facing the killer, lie by lie. This says who did it and what proves it, so like the solutions it stays on the server.
 * The browser is sent one step at a time.
 */

/** This many wrong choices end the conversation. */
const TOO_MANY = 3;

interface Step {
  kind: FaceoffStep['kind'];
  text: string;
  /** Clues that break a lie. */
  breaks?: string[];
  /** Words to choose from. Only `right` keeps the pressure on. */
  replies?: string[];
  right?: number;
  /** Lines before this step that depend on what the player told her. */
  before?: { flag: string; line: Line }[];
  /** Lines after the right choice. */
  after: Line[];
}

interface Confrontation {
  place: Pick<Faceoff, 'person' | 'objective' | 'position' | 'facing'>;
  opening: Line[];
  steps: Step[];
  /** Said after a wrong choice. The last one ends it. */
  mistakes: Line[];
}

const nora = (text: string): Line => ({ speaker: 'Nora Strand', text });
const rhea = (text: string): Line => ({ speaker: 'Rhea Kade', text });
const lund = (text: string): Line => ({ speaker: 'Constable Bea Lund', text });
const voice = (text: string): Line => ({ speaker: 'Voice', text });

const CONFRONTATIONS: Record<string, Confrontation> = {
  'm01-ninth-line': {
    place: { person: 'nora', objective: 'Face her at the end of the pier', position: [0.2, 0, -59.6], facing: 0 },
    opening: [nora('(Athanu mokaalla meeda unna chotu vaipu choosthundi.) Neellu perugutunnayi, Detective. Vinandi.')],
    steps: [
      {
        kind: 'proof',
        text: 'Athani peru nenu ee roju varaku eppudu vinaledu.',
        breaks: ['mina-statement'],
        after: [nora('Aa ammayi. Paapam. Entha prema undo aa voice lo.')],
      },
      {
        kind: 'proof',
        text: 'Athanu ardharaatri 12:30 ki chanipoyadu. Appudu nenu camera mundu unna.',
        breaks: ['gauge-roll'],
        after: [nora('Aa gauge nene repair chesa. Naaku thappa evariki adi chadavadam raadu anukunna.')],
      },
      {
        kind: 'proof',
        text: 'Vaana lo aa gate thanantha thaane teruchukuntundi.',
        breaks: ['gate-record'],
        after: [nora('Meeru alasipoyaru, Detective. Alasipoyina vaallu lekkalo thappu chestharu.')],
      },
      {
        kind: 'reply',
        before: [
          { flag: 'sleep-faces', line: nora('Ee rojutho inko mokham kalusthundi.') },
          { flag: 'sleep-mistakes', line: nora('Idi kooda oka thappe aithe?') },
          { flag: 'sleep-fine', line: nora('Baagane nidrapothara? Abaddham. Nenu cup ichinappude mee cheyyi vanikindi.') },
          { flag: 'lost-someone', line: nora('Okariki sahayam cheyaleka poyaru. Anduke ithanni vadalaleka pothunnaru.') },
        ],
        text: 'Cheppandi, Detective. Meeku nijam ga antha nammakam unda?',
        replies: ['Naa gurinchi meeku emi theliyadu.', 'Nenu thappu cheyaledu.', '(Emi matladaku.)'],
        right: 2,
        after: [nora('... (Aame mundhu choopu thippukuntundi.)')],
      },
      {
        kind: 'proof',
        text: 'Idi pichi vaadi pani. Naa laanti vaallu ilaa cheyaru.',
        breaks: ['nine-lines'],
        after: [nora('(Goda vaipu choosthundi. Aame velu gaali lo kadulthundi. Okati, rendu, moodu, naalugu, aidu.)'), nora('... Aidava geetha.')],
      },
      {
        kind: 'proof',
        text: 'Tunnel lo evaraina unnarani naaku theliyadu.',
        breaks: ['recorder'],
        after: [
          lund('Recorder charge ayyindi, madam. Meeru idi vinali.'),
          voice('Bhayapadakandi. Akkade undandi, evaro vasthunnaru.'),
          voice('Edama vaipu light kanipisthunda? Atu nadavandi. Thondara ledu.'),
          nora('...'),
          rhea('Meeru enduku athanitho matladaru?'),
          nora('Bhayapadithe manushulu parigeduthaaru. Athanu parigedithe... bathikevadu.'),
          nora('(Rendu chethulu mundhuki chaachi, neeti vaipu choosthundi.) High water, 12:15 ki. Ee saari nijam cheppa.'),
        ],
      },
    ],
    mistakes: [
      nora('Idi deeniki sambandham ledu, Detective. Malli aalochinchandi.'),
      nora('Meeru oohisthunnaru. Nidra lenappudu alaage avuthundi.'),
      nora('Ika chaalu. Inka emi maatladanu. Naa cups naaku ivvandi.'),
    ],
  },
};

const id = z.string().max(64);
export const answerSchema = z.object({
  mission: id,
  step: z.number().int().min(0).max(50),
  /** A clue, or the number of a reply. */
  answer: z.union([id, z.number().int().min(0).max(10)]),
  wrong: z.number().int().min(0).max(TOO_MANY),
  clues: z.array(id).max(100),
  flags: z.array(id).max(200),
});

const confrontationOf = (mission: string) => (Object.hasOwn(CONFRONTATIONS, mission) ? CONFRONTATIONS[mission] : undefined);

/** Only what the player may see. */
function show(c: Confrontation, index: number): FaceoffStep {
  const { kind, text, replies = [] } = c.steps[index]!;
  return { step: index, kind, text, replies, close: index / (c.steps.length - 1) };
}

const linesBefore = (c: Confrontation, index: number, flags: string[]) =>
  (c.steps[index]!.before ?? []).filter((b) => flags.includes(b.flag)).map((b) => b.line);

/** Null when the accused did not do it, or when this mission ends with the accusation. */
export function confront(mission: string, suspect: string, flags: string[]): Faceoff | null {
  const c = confrontationOf(mission);
  if (!c || !isCulprit(mission, suspect)) return null;
  return { ...c.place, now: show(c, 0), wrong: 0, said: [...c.opening, ...linesBefore(c, 0, flags)], outcome: null };
}

/** What happens after one choice: the next state of the conversation. Null when there is no such step. */
export function answerLie({ mission, step, answer, wrong, clues, flags }: z.infer<typeof answerSchema>): Faceoff | null {
  const c = confrontationOf(mission);
  const now = c?.steps[step];
  if (!c || !now) return null;
  const right = now.kind === 'reply' ? answer === now.right : now.breaks!.includes(String(answer)) && clues.includes(String(answer));
  const result = (index: number, said: Line[], count: number, outcome: Outcome | null): Faceoff => ({ ...c.place, now: show(c, index), wrong: count, said, outcome });

  if (!right) {
    const over = wrong + 1 >= TOO_MANY;
    const said = [c.mistakes[Math.min(wrong, TOO_MANY - 1)]!];
    if (over) return result(step, said, TOO_MANY, endingOf(mission, 'weak', flags));
    // Words cannot be taken back, so a wrong reply still moves on.
    if (now.kind === 'reply') return result(step + 1, [...said, ...linesBefore(c, step + 1, flags)], wrong + 1, null);
    return result(step, said, wrong + 1, null);
  }
  if (step + 1 < c.steps.length) return result(step + 1, [...now.after, ...linesBefore(c, step + 1, flags)], wrong, null);
  return result(step, now.after, wrong, judge({ mission, suspect: c.place.person, clues, flags }));
}
