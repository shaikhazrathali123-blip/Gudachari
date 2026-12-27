import type { CaseState } from '../missions/caseState';
import { useCase } from '../missions/caseStore';
import { currentObjective } from '../missions/engine';
import type { LevelId } from '@/content/schema';
import { LEVELS } from '../world/levels';
import type { WorldSnapshot } from './saves';
import { captureWorld, restoreWorld, session, standing } from './session';
import { useGame } from './store';

/**
 * Where a failure sends Riya: the world as it was at the last checkpoint. In free roam, or with no checkpoint,
 * the start point on foot, with everything else left as it is. The map marker is always kept.
 */
export function returnPoint(now: WorldSnapshot, checkpoint: WorldSnapshot | null, freeRoam: boolean, level: LevelId): WorldSnapshot {
  if (checkpoint && !freeRoam) return { ...checkpoint, marker: now.marker };
  return { ...now, player: standing(LEVELS[level]), driving: null };
}

/** Everything learned so far stays. Only an attempt under way, such as a race or a tail, starts again. */
export function afterFailure(state: CaseState): CaseState {
  const { engaged, elapsed, attempts } = state.run;
  return engaged || elapsed > 0 ? { ...state, run: { engaged: false, elapsed: 0, attempts: attempts + 1 } } : state;
}

/** Remembers the world when a case opens and each time an objective is completed. */
export function trackCheckpoints(): () => void {
  const remember = () => {
    session.checkpoint = captureWorld() ?? session.checkpoint;
  };
  const stopGame = useGame.subscribe((now, before) => {
    if (now.phase === 'playing' && before.phase === 'loading') remember();
  });
  const stopCase = useCase.subscribe((now, before) => {
    if (now.content && now.round === before.round && now.state.objective !== before.state.objective) remember();
  });
  return () => {
    stopGame();
    stopCase();
  };
}

/** Stops play and shows why. From here on, saves hold the place to go back to. */
export function failMission(reason: string): void {
  const now = captureWorld();
  const { content, state } = useCase.getState();
  if (!now || !content || useGame.getState().panel !== null) return;
  const freeRoam = currentObjective(content, state)?.type === 'roam';
  session.checkpoint = returnPoint(now, session.checkpoint, freeRoam, useGame.getState().level);
  // Before the panel, because opening it saves the game.
  useCase.setState({ state: afterFailure(state) });
  useGame.getState().set({ panel: 'failed', failure: reason, target: null, meter: null });
}

/** Puts the world back, with heat, health and ammunition as new, and returns control. */
export function retryFromCheckpoint(): void {
  if (useGame.getState().panel !== 'failed') return;
  restoreWorld(session.checkpoint);
  useGame.getState().set({ panel: null, failure: null });
}
