import { create } from 'zustand';
import { CASES, type CaseContent } from '@/content';
import type { LevelId, Spot } from '@/content/schema';
import { captureWorld, restoreWorld, session } from '../core/session';
import { SAVE_VERSION, type Save, type WorldSnapshot, writeSave } from '../core/saves';
import { LEVELS } from '../world/levels';
import { isLive, useGame } from '../core/store';
import { type CaseState, newCaseState } from './caseState';
import { type CaseEvent, currentObjective, reduce } from './engine';

interface CaseStore {
  /** Goes up each time a case is started or loaded, so the world is rebuilt. */
  round: number;
  content: CaseContent | null;
  state: CaseState;
  dispatch: (event: CaseEvent) => void;
}

export const useCase = create<CaseStore>()((set, get) => ({
  round: 0,
  content: null,
  state: newCaseState(),
  dispatch: (event) => {
    const { content, state } = get();
    if (!content) return;
    const next = reduce(content, state, event);
    if (next !== state) set({ state: next });
  },
}));

/** The place shown behind the title screen. */
const TITLE_LEVEL: LevelId = 'pier-9';

/** Where things go once the right place has been built. */
let pending: WorldSnapshot | null = null;

/** Opens a mission. Returns true when the player gets control straight away. */
export function startCase(mission: string, save: Save | null): boolean {
  const content = CASES[mission];
  if (!content) return false;
  const state = save?.case ?? newCaseState();
  pending = save?.world ?? null;
  session.people = {};
  for (const [id, walked] of Object.entries(pending?.people ?? {})) session.people[id] = { x: 0, z: 0, walked, arrived: false };
  // Set before the case, so nothing is saved until the world matches it.
  useGame.getState().set({ phase: 'loading' });
  useCase.setState((s) => ({ round: s.round + 1, content, state }));
  goTo(content.mission.level);
  return openPanel(save !== null) === null;
}

export function leaveCase(): void {
  useCase.setState({ content: null, state: newCaseState() });
  useGame.getState().set({ panel: null, inspecting: null, target: null, meter: null });
}

export function toTitle(): void {
  leaveCase();
  pending = null;
  useGame.getState().set({ phase: 'loading' });
  goTo(TITLE_LEVEL);
}

function goTo(level: LevelId): void {
  if (useGame.getState().level === level && session.player) enterWorld();
  // The new place calls enterWorld when it is ready.
  else useGame.getState().set({ level });
}

function openPanel(saved: boolean) {
  const { state, content } = useCase.getState();
  return waitingPanel() ?? (state.talk ? 'talk' : saved ? null : content?.mission.opening.length ? 'opening' : 'intro');
}

/** Opens the screen for something that is worked out with the hands. */
export function openSpot(spot: Spot): void {
  useCase.getState().dispatch({ type: 'open', spot: spot.id });
  useGame.getState().set({ panel: spot.puzzle, inspecting: spot.clue ?? null, target: null });
}

/** A screen the player cannot walk away from, if there is one. */
export function waitingPanel() {
  const { content, state } = useCase.getState();
  if (state.outcome) return 'ending';
  if (state.credits) return 'credits';
  return content && currentObjective(content, state)?.type === 'choice' ? 'choice' : null;
}

/** Puts everything in position and shows it. Called when a place has finished loading. */
export function enterWorld(): void {
  session.level = LEVELS[useGame.getState().level];
  restoreWorld(pending);
  const { content, state } = useCase.getState();
  useGame.getState().set({
    phase: content ? 'playing' : 'ready',
    panel: content ? openPanel(pending !== null) : null,
    inspecting: null,
    target: null,
    meter: null,
    seenThought: state.thought.n,
  });
}

let writing: Promise<void> = Promise.resolve();

/** Saves run one after another, so an older one can never overwrite a newer one. */
export function saveNow(): Promise<void> {
  if (useGame.getState().phase === 'loading') return writing;
  const { content, state } = useCase.getState();
  const world = captureWorld();
  if (!content || !world) return writing;
  const save: Save = { version: SAVE_VERSION, mission: content.mission.id, savedAt: Date.now(), case: state, world };
  writing = writing.then(async () => {
    try {
      await writeSave(save);
      if (useGame.getState().saveFailed) useGame.getState().set({ saveFailed: false });
    } catch (error) {
      console.error('Saving failed', error);
      useGame.getState().set({ saveFailed: true });
    }
  });
  return writing;
}

const SOON_MS = 400;
const REGULAR_MS = 3000;

/** Saves at once after each objective, shortly after any other progress, and regularly while walking about. */
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stopCase = useCase.subscribe((now, before) => {
    if (now.state === before.state || !now.content) return;
    const important = now.round !== before.round || now.state.objective !== before.state.objective;
    if (important) {
      clearTimeout(timer);
      timer = undefined;
      void saveNow();
    } else {
      timer ??= setTimeout(() => {
        timer = undefined;
        void saveNow();
      }, SOON_MS);
    }
  });
  const stopGame = useGame.subscribe((now, before) => {
    if (now.phase !== before.phase || now.panel !== before.panel) void saveNow();
  });
  const regular = setInterval(() => {
    if (isLive()) void saveNow();
  }, REGULAR_MS);
  return () => {
    stopCase();
    stopGame();
    clearTimeout(timer);
    clearInterval(regular);
  };
}
