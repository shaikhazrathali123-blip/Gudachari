import { z } from 'zod';
import type { Line } from '@/content/schema';
import type { Faceoff, FaceoffStep, Outcome } from '@/game/missions/caseState';
import { isCulprit, judge } from './accuse';
import { englishFor } from './english';

/**
 * Facing the killer, lie by lie. This says who did it and what proves it, so like the solutions it stays on the server.
 * The browser is sent one step at a time.
 */

interface Step {
  kind: FaceoffStep['kind'];
  text: string;
  /** Said by somebody else. */
  speaker?: string;
  /** The clue that breaks a lie. */
  breaks?: string;
  /** The clues to choose from, in the order shown, and what she says to each wrong one. */
  cards?: Record<string, string | null>;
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
  /** Said after the wrong words, and after a clue that is not one of the cards. */
  unmoved: Line;
}

const nora = (text: string): Line => ({ speaker: 'Nirmala Devi', text });
const rhea = (text: string): Line => ({ speaker: 'Riya Varma', text });
const voice = (text: string): Line => ({ speaker: 'Voice', text });

const CONFRONTATIONS: Record<string, Confrontation> = {
  'm01-ninth-line': {
    place: { person: 'nora', objective: 'Face her at the end of the jetty', position: [0.2, 0, -59.6], facing: 0 },
    opening: [nora('(Athanu mokaalla meeda unna chotu vaipu choosthundi.) Neellu perugutunnayi, Detective. Vinandi.')],
    steps: [
      {
        kind: 'proof',
        text: 'Athani peru nenu ee roju varaku eppudu vinaledu.',
        breaks: 'mina-statement',
        cards: { notebook: 'Aa pusthakam lo naa peru undaa?', camera: 'Veepu choosi manushulani gurthu padathara?', 'mina-statement': null },
        after: [nora('Aa ammayi. Paapam. Entha prema undo aa voice lo.')],
      },
      {
        kind: 'proof',
        text: 'Athanu ardharaatri 12:30 ki chanipoyadu. Appudu nenu camera mundu unna.',
        breaks: 'gauge-roll',
        cards: { winch: 'Adi ekkada ani cheppindi. Eppudu ani kaadu.', 'gauge-roll': null, 'mina-photo': 'Adi thellavaru jhaamuna theesindi, Detective.' },
        after: [nora('Aa gauge nene repair chesa. Naaku thappa evariki adi chadavadam raadu anukunna.')],
      },
      {
        kind: 'proof',
        text: 'Vaana lo aa gate thanantha thaane teruchukuntundi.',
        breaks: 'gate-record',
        cards: { 'gate-record': null, notebook: 'Varsham gurinchi raasadu. Gate gurinchi kaadu.', hands: 'Paapam. Kaani gate ki chethulu levu.' },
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
        breaks: 'nine-lines',
        cards: { hands: 'Nenu athanni muttukoledu.', 'nine-lines': null, 'mina-photo': 'Adi Paidi light. Naadi kaadu.' },
        after: [nora('(Goda vaipu choosthundi. Aame velu gaali lo kadulthundi. Okati, rendu, moodu, naalugu, aidu.)'), nora('... Aidava geetha.'), nora('... Kaani tunnel lo evaraina unnarani naaku theliyadu.')],
      },
      {
        kind: 'play',
        speaker: 'Constable Bhavani Naidu',
        text: 'Recorder charge ayyindi, madam. Meeru idi vinali.',
        after: [
          voice('Bhayapadakandi. Akkade undandi, evaro vasthunnaru.'),
          voice('Edama vaipu light kanipisthunda? Atu nadavandi. Thondara ledu.'),
          nora('...'),
          rhea('Meeru enduku athanitho matladaru?'),
          nora('Bhayapadithe manushulu parigeduthaaru. Athanu parigedithe... bathikevadu.'),
          nora('(Rendu chethulu mundhuki chaachi, neeti vaipu choosthundi.) High water, 12:15 ki. Ee saari nijam cheppa.'),
        ],
      },
    ],
    unmoved: nora('(Navvuthundi.) Thondara ledu, Detective. Malli aalochinchandi.'),
  },
};

const id = z.string().max(64);
export const answerSchema = z.object({
  mission: id,
  step: z.number().int().min(0).max(50),
  /** A clue, or the number of a reply. */
  answer: z.union([id, z.number().int().min(0).max(10)]),
  wrong: z.number().int().min(0).max(100_000),
  clues: z.array(id).max(100),
  flags: z.array(id).max(200),
});

const confrontationOf = (mission: string) => (Object.hasOwn(CONFRONTATIONS, mission) ? CONFRONTATIONS[mission] : undefined);

/** Only what the player may see. */
function show(c: Confrontation, index: number): FaceoffStep {
  const { kind, speaker, text, replies = [], cards = {} } = c.steps[index]!;
  return { step: index, kind, speaker, text, replies, cards: Object.keys(cards), close: index / (c.steps.length - 1) };
}

/** The whole state that is sent, with the English for its lines. */
function state(c: Confrontation, index: number, said: Line[], wrong: number, outcome: Outcome | null): Faceoff {
  const now = show(c, index);
  return { ...c.place, now, wrong, said, outcome, english: englishFor([now.text, ...now.replies, ...said.map((l) => l.text)]) };
}

const linesBefore = (c: Confrontation, index: number, flags: string[]) =>
  (c.steps[index]!.before ?? []).filter((b) => flags.includes(b.flag)).map((b) => b.line);

/** Null when the accused did not do it, or when this mission ends with the accusation. */
export function confront(mission: string, suspect: string, flags: string[]): Faceoff | null {
  const c = confrontationOf(mission);
  if (!c || !isCulprit(mission, suspect)) return null;
  return state(c, 0, [...c.opening, ...linesBefore(c, 0, flags)], 0, null);
}

/** What happens after one choice: the next state of the conversation. Null when there is no such step. */
export function answerLie({ mission, step, answer, wrong, clues, flags }: z.infer<typeof answerSchema>): Faceoff | null {
  const c = confrontationOf(mission);
  const now = c?.steps[step];
  if (!c || !now) return null;
  const right = now.kind === 'play' || (now.kind === 'reply' ? answer === now.right : answer === now.breaks && clues.includes(now.breaks));

  if (!right) {
    // The question stays open for as long as it takes.
    const own = now.cards && Object.hasOwn(now.cards, String(answer)) ? now.cards[String(answer)] : null;
    return state(c, step, [own ? { ...c.unmoved, text: own } : c.unmoved], wrong + 1, null);
  }
  if (step + 1 < c.steps.length) return state(c, step + 1, [...now.after, ...linesBefore(c, step + 1, flags)], wrong, null);
  return state(c, step, now.after, wrong, judge({ mission, suspect: c.place.person, clues, flags }));
}
