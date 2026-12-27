import { z } from 'zod';
import { caseStateSchema } from '../missions/caseState';

/** Saves live in the browser's IndexedDB. Cloud copies arrive in Phase 7. */

export const SAVE_VERSION = 6;

const num = z.number();
export const worldSnapshotSchema = z.object({
  player: z.object({ x: num, y: num, z: num, yaw: num, pitch: num, facing: num, crouch: z.boolean() }),
  /** Position then rotation of every movable crate. */
  crates: z.record(z.string(), z.array(num).length(7)),
  /** Metres walked along their path by each person. */
  people: z.record(z.string(), num),
  /** Position then rotation of every vehicle, and its damage from 0 to 1. */
  vehicles: z.record(z.string(), z.object({ at: z.array(num).length(7), damage: num.min(0).max(1) })),
  /** The vehicle Riya is driving. Null on foot. */
  driving: z.string().nullable(),
  /** The place chosen on the city map. */
  marker: z.object({ x: num, z: num }).nullable(),
});
export type WorldSnapshot = z.infer<typeof worldSnapshotSchema>;

const saveSchema = z.object({
  version: z.literal(SAVE_VERSION),
  mission: z.string(),
  savedAt: num,
  case: caseStateSchema,
  world: worldSnapshotSchema,
});
export type Save = z.infer<typeof saveSchema>;

/** Returns null when a save can no longer be used, and that mission starts again. */
type Upgrade = (old: Record<string, unknown>) => Record<string, unknown> | null;

/** UPGRADES[n] turns a version n save into version n + 1. Add one each time the save format changes. */
const UPGRADES: Record<number, Upgrade> = {
  // Version 2 added the radio briefing and the car.
  1: (old) => ({
    ...old,
    case: { ...(old.case as object), radio: 0 },
    world: { ...(old.world as object), car: null },
  }),
  // Version 3 allows several vehicles, damage and a map marker.
  2: (old) => {
    const { car, ...world } = old.world as { car: { at: number[]; driving: boolean } | null };
    return {
      ...old,
      world: { ...world, vehicles: car ? { car: { at: car.at, damage: 0 } } : {}, driving: car?.driving ? 'car' : null, marker: null },
    };
  },
  // Low Water became a complete mystery with different steps, so half-played older ones start again.
  3: (old) => (old.mission === 'm01-low-water' ? null : old),
  // Version 5 added the profile, credits and facing the killer. The Ninth Line took the place of Low Water.
  4: (old) =>
    old.mission === 'm01-low-water' ? null : { ...old, case: { profile: {}, believed: [], credits: false, faceoff: null, ...(old.case as object) } },
  // The Ninth Line has fewer clues and different steps, so half-played older ones start again.
  5: (old) => (old.mission === 'm01-ninth-line' ? null : old),
};

export function upgradeSave(raw: unknown, upgrades = UPGRADES, target: number = SAVE_VERSION): unknown {
  let save = raw as Record<string, unknown> | null;
  while (typeof save?.version === 'number' && save.version < target) {
    const step = upgrades[save.version];
    const next = step?.(save);
    if (!next) return null;
    save = { ...next, version: save.version + 1 };
  }
  return save;
}

/** Null when the data is not a save this version of the game can read. */
export function parseSave(raw: unknown): Save | null {
  const result = saveSchema.safeParse(upgradeSave(raw));
  return result.success ? result.data : null;
}

const DB = 'ninth-tide';
const STORE = 'saves';

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const open = indexedDB.open(DB, 1);
  open.onupgradeneeded = () => open.result.createObjectStore(STORE);
  const db = await request(open);
  try {
    const tx = db.transaction(STORE, mode);
    const finished = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
    const result = await request(work(tx.objectStore(STORE)));
    await finished;
    return result;
  } finally {
    db.close();
  }
}

export async function writeSave(save: Save): Promise<void> {
  await withStore('readwrite', (s) => s.put(save, save.mission));
}

/** Every readable save, by mission. Each mission has one automatic slot. */
export async function readSaves(): Promise<Record<string, Save>> {
  const saves = (await withStore('readonly', (s) => s.getAll())).map(parseSave).filter((s) => s !== null);
  return Object.fromEntries(saves.map((s) => [s.mission, s]));
}
