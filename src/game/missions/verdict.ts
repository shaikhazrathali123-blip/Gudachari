import { useGame } from '../core/store';
import type { Line } from '@/content/schema';
import { faceoffSchema, lineSchema, outcomeSchema } from './caseState';
import { useCase } from './caseStore';

/** Everything that asks the server how the case ends. The browser never holds the solution. */

async function ask(path: string, body: object): Promise<unknown> {
  const { content, state } = useCase.getState();
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mission: content!.mission.id, clues: state.clues, flags: state.flags, ...body }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`${path} failed: ${response.status}`);
  return response.json();
}

/** A question that came back instead of a verdict, or whether the answer arrived at all. */
export type Sent = { ok: boolean; doubt?: Line };

/** Sends a question and uses the answer, unless the player has left this case in the meantime. */
async function send(path: string, body: object): Promise<Sent> {
  const { round, dispatch } = useCase.getState();
  try {
    const answer = (await ask(path, body)) as { faceoff?: unknown; doubt?: unknown };
    if (answer.doubt) return { ok: true, doubt: lineSchema.parse(answer.doubt) };
    const next = answer.faceoff ? { type: 'faceoff' as const, faceoff: faceoffSchema.parse(answer.faceoff) } : { type: 'outcome' as const, outcome: outcomeSchema.parse(answer) };
    const { phase } = useGame.getState();
    if (useCase.getState().round === round && (phase === 'playing' || phase === 'paused')) dispatch(next);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false };
  }
}

/** `final` is for a charge that has already been made. Otherwise somebody may question it first. */
export const accuse = (suspect: string, final = false) => send('/api/accuse', { suspect, final });

/** `answer` is a clue, or the number of a reply. */
export function answerFaceoff(answer: string | number): Promise<Sent> {
  const { now, wrong } = useCase.getState().state.faceoff!;
  return send('/api/faceoff', { answer, step: now.step, wrong });
}
