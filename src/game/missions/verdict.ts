import { useGame } from '../core/store';
import type { Line } from '@/content/schema';
import { faceoffSchema, lineSchema, outcomeSchema } from './caseState';
import { useCase } from './caseStore';

/** Everything that asks the server how the case ends. The browser never holds the solution. */

/**
 * The Android app plays without a network, so it carries the backend routes and calls them directly.
 * The imports must stay inside this `if`. That is what keeps the solutions out of the website.
 */
async function post(path: string, init: RequestInit): Promise<Response> {
  if (process.env.OFFLINE) {
    const { POST } = path === '/api/accuse' ? await import('@/app/api/accuse/route') : await import('@/app/api/faceoff/route');
    return POST(new Request(new URL(path, window.location.origin), init));
  }
  return fetch(path, init);
}

async function ask(path: string, body: object): Promise<unknown> {
  const { content, state } = useCase.getState();
  const init: RequestInit = {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mission: content!.mission.id, clues: state.clues, flags: state.flags, ...body }),
    signal: AbortSignal.timeout(10_000),
  };
  const response = await post(path, init);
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
