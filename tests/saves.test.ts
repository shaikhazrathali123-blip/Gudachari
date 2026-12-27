import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { CASES } from '@/content';
import { POST } from '@/app/api/accuse/route';
import { bindingsSchema, completeBindings, DEFAULT_BINDINGS } from '@/game/core/bindings';
import { SAVE_VERSION, type Save, parseSave, readSaves, upgradeSave, writeSave } from '@/game/core/saves';
import { newCaseState } from '@/game/missions/caseState';
import { reduce } from '@/game/missions/engine';

const save = (): Save => {
  let state = newCaseState();
  const c = CASES['t01-dead-air']!;
  for (const clue of ['radio', 'ledger']) state = reduce(c, state, { type: 'collect', clue });
  state = reduce(c, state, { type: 'talk', person: 'piet' });
  state = reduce(c, state, { type: 'choose', choice: 1 });
  state = reduce(c, state, { type: 'moveCard', clue: 'radio', x: 0.3, y: 0.7 });
  return {
    version: SAVE_VERSION,
    mission: 't01-dead-air',
    savedAt: 1,
    case: state,
    world: {
      player: { x: 1.25, y: 0, z: -3, yaw: 0.4, pitch: 0.1, facing: 2, crouch: true },
      crates: { 'crate-1': [1, 2, 3, 0, 0, 0, 1] },
      people: { holt: 12.5 },
      vehicles: { car: { at: [1, 0, 2, 0, 0, 0, 1], damage: 0.25 } },
      driving: null,
      marker: { x: 40, z: 300 },
    },
  };
};

it('starts with no save, then reads back exactly what was written', async () => {
  expect(await readSaves()).toEqual({});
  await writeSave(save());
  await writeSave({ ...save(), mission: 't02-training' });
  await writeSave({ ...save(), savedAt: 2 });
  expect(await readSaves()).toEqual({
    't01-dead-air': { ...save(), savedAt: 2 },
    't02-training': { ...save(), mission: 't02-training' },
  });
});

it('refuses damaged, newer or unknown saves instead of crashing', () => {
  expect(parseSave(undefined)).toBeNull();
  expect(parseSave({ ...save(), version: SAVE_VERSION + 1 })).toBeNull();
  expect(parseSave({ ...save(), case: { ...save().case, clues: 'radio' } })).toBeNull();
  expect(parseSave({ ...save(), version: 0 })).toBeNull();
});

it('upgrades old saves one version at a time', () => {
  const upgrades = { 1: (o: object) => ({ ...o, b: 1 }), 2: (o: object) => ({ ...o, c: 2 }) };
  expect(upgradeSave({ version: 1, a: 0 }, upgrades, 3)).toEqual({ version: 3, a: 0, b: 1, c: 2 });
});

it('opens saves made before cars and the radio existed', () => {
  const { vehicles: _v, driving: _d, marker: _m, ...world } = save().world;
  const { radio: _r, ...rest } = save().case;
  expect(parseSave({ ...save(), version: 1, world, case: rest })).toEqual({ ...save(), world: { ...world, vehicles: {}, driving: null, marker: null } });
});

it('opens saves made when there was only one car', () => {
  const { vehicles: _v, driving: _d, marker: _m, ...world } = save().world;
  const at = [1, 0, 2, 0, 0, 0, 1];
  const old = (driving: boolean) => parseSave({ ...save(), version: 2, world: { ...world, car: { at, driving } } })?.world;
  expect(old(true)).toEqual({ ...world, vehicles: { car: { at, damage: 0 } }, driving: 'car', marker: null });
  expect(old(false)?.driving).toBeNull();
});

it('starts Low Water again when the save is from its shorter version, and keeps the others', () => {
  expect(parseSave({ ...save(), version: 3 })).toEqual(save());
  expect(parseSave({ ...save(), version: 3, mission: 'm01-low-water' })).toBeNull();
  expect(parseSave({ ...save(), mission: 'm01-low-water' })).not.toBeNull();
  // The Ninth Line got new steps in version 6.
  expect(parseSave({ ...save(), version: 5, mission: 'm01-ninth-line' })).toBeNull();
  expect(parseSave({ ...save(), version: 5 })).toEqual(save());
});

it('keeps keys chosen in Phase 1 when new actions are added', () => {
  const { interact: _i, focus: _f, board: _b, ...old } = { ...DEFAULT_BINDINGS, crouch: 'KeyE' };
  const next = bindingsSchema.parse(completeBindings(old));
  expect(next.crouch).toBe('KeyE');
  expect(new Set(Object.values(next)).size).toBe(Object.keys(next).length);
});

it('checks accusations on the server and rejects bad requests', async () => {
  const post = async (body: unknown) => {
    const r = await POST(new Request('http://localhost/api/accuse', { method: 'POST', body: JSON.stringify(body) }));
    return [r.status, (await r.json()).verdict];
  };
  const clues = ['ledger', 'ticket', 'key'];
  expect(await post({ mission: 't01-dead-air', suspect: 'lena', clues })).toEqual([200, 'solved']);
  expect(await post({ mission: 't01-dead-air', suspect: 'lena', clues: [] })).toEqual([200, 'weak']);
  expect(await post({ mission: 'constructor', suspect: 'lena', clues })).toEqual([404, undefined]);
  expect(await post({ mission: 't01-dead-air' })).toEqual([400, undefined]);
});
