import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { afterFailure, failMission, retryFromCheckpoint, returnPoint, trackCheckpoints } from '@/game/core/failure';
import { type WorldSnapshot, parseSave, readSaves } from '@/game/core/saves';
import { session } from '@/game/core/session';
import { isLive, useGame } from '@/game/core/store';
import { newCaseState } from '@/game/missions/caseState';
import { leaveCase, saveNow, startAutosave, startCase, useCase } from '@/game/missions/caseStore';
import { LEVELS } from '@/game/world/levels';

const REASON = 'Off the case.';
let player: WorldSnapshot['player'];
let stops: (() => void)[] = [];
const place = (x: number) => (player = { ...player, x });
const world = (x: number): WorldSnapshot => ({
  player: { x, y: 0, z: 0, yaw: 0, pitch: 0, facing: 0, crouch: false },
  crates: {}, people: {}, vehicles: {}, driving: null, marker: { x, z: x },
});

beforeEach(() => {
  player = world(0).player;
  session.player = { capture: () => player, restore: (p) => void (player = p), stand: () => undefined };
  session.checkpoint = null;
  stops = [startAutosave(), trackCheckpoints()];
});
afterEach(async () => {
  await saveNow();
  stops.forEach((stop) => stop());
  leaveCase();
});

/** Opens a mission as if its place had been built already. */
const open = (mission: string, level: 'test-area' | 'city') => {
  useGame.getState().set({ level });
  startCase(mission, null);
  useGame.getState().set({ panel: null });
};
const saved = async (mission: string) => {
  await saveNow();
  return parseSave((await readSaves())[mission])!;
};

it('goes back to the checkpoint, or to the start point on foot in free roam', () => {
  expect(returnPoint(world(9), world(1), false, 'city')).toEqual({ ...world(1), marker: { x: 9, z: 9 } });
  const [x, y, z] = LEVELS.city.spawn;
  for (const back of [returnPoint({ ...world(9), driving: 'car' }, world(1), true, 'city'), returnPoint(world(9), null, false, 'city')]) {
    expect(back).toMatchObject({ player: { x, y, z }, driving: null, marker: { x: 9, z: 9 } });
  }
});

it('keeps everything learned and restarts only an attempt under way', () => {
  const state = { ...newCaseState(), clues: ['radio'], objective: 1 };
  expect(afterFailure(state)).toBe(state);
  const running = { ...state, run: { engaged: true, elapsed: 4, attempts: 1 } };
  expect(afterFailure(running)).toEqual({ ...state, run: { engaged: false, elapsed: 0, attempts: 2 } });
});

it('stops play, saves the checkpoint instead of the failure, and puts everything back', async () => {
  open('t01-dead-air', 'test-area');
  place(5);
  useCase.setState((s) => ({ state: { ...s.state, objective: 1 } }));
  place(20);
  useCase.getState().dispatch({ type: 'collect', clue: 'radio' });
  expect(useCase.getState().state.clues).toContain('radio');
  useGame.getState().set({ heat: 2, health: 40, ammo: 3 });
  expect(isLive()).toBe(true);

  failMission(REASON);
  expect(isLive()).toBe(false);
  expect(useGame.getState()).toMatchObject({ panel: 'failed', failure: REASON });
  const save = await saved('t01-dead-air');
  expect(save.world.player.x).toBe(5);
  expect(save.case).toMatchObject({ objective: 1, clues: ['radio'] });
  expect(JSON.stringify(save)).not.toContain(REASON);

  retryFromCheckpoint();
  expect(isLive()).toBe(true);
  expect(player.x).toBe(5);
  expect(useGame.getState()).toMatchObject({ panel: null, failure: null, heat: 0, health: 100, ammo: 12 });
  expect(useCase.getState().state.clues).toContain('radio');

  // Loading the save made while the panel was open leads to the same place, with play running.
  place(30);
  startCase('t01-dead-air', save);
  expect(player.x).toBe(5);
  expect(isLive()).toBe(true);
});

it('returns to the start point in free roam', async () => {
  open('t03-free-roam', 'city');
  useGame.getState().set({ driving: false });
  place(200);
  failMission(REASON);
  expect((await saved('t03-free-roam')).world.player.x).toBe(LEVELS.city.spawn[0]);
  retryFromCheckpoint();
  expect(player.x).toBe(LEVELS.city.spawn[0]);
});

it('does nothing without a case or behind another screen', () => {
  failMission(REASON);
  expect(useGame.getState().panel).toBeNull();
  open('t01-dead-air', 'test-area');
  useGame.getState().set({ panel: 'board' });
  failMission(REASON);
  expect(useGame.getState().panel).toBe('board');
});
