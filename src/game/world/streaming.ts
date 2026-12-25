import { DISTRICTS, type DistrictId, distanceTo } from './city';

/** Districts load when this close, which is past where the fog has hidden most of them. */
export const LOAD_DISTANCE = 190;
/** Further than loading, so driving along a border does not load and unload the same district again and again. */
export const UNLOAD_DISTANCE = 250;

/** Loading in small steps. Returns what to call to take everything away again. */
export type Loader = (id: DistrictId) => Generator<void, () => void>;

type Work = Generator<void, () => void>;

/**
 * Loads and unloads districts by distance. Each call to `update` does a little work and stops when its time
 * is used up, so driving never waits for loading.
 */
export class Streamer {
  /** Goes up with every load. Only for checking. */
  loads = 0;
  private readonly loaded = new Map<DistrictId, () => void>();
  private busy: { id: DistrictId; work: Work } | null = null;

  constructor(
    private readonly load: Loader,
    private readonly now: () => number = () => performance.now(),
  ) {}

  get count(): number {
    return this.loaded.size;
  }

  has(id: DistrictId): boolean {
    return this.loaded.has(id);
  }

  /** Call once per frame. Always makes some progress, even when a single step takes longer than the budget. */
  update(x: number, z: number, budgetMs: number): void {
    const end = this.now() + budgetMs;
    if (!this.busy) {
      // One district is taken away per frame, and never in the same frame as loading.
      for (const id of DISTRICTS) {
        if (!this.loaded.has(id) || distanceTo(id, x, z) <= UNLOAD_DISTANCE) continue;
        this.unload(id);
        return;
      }
      const next = this.nearestWanted(x, z);
      if (!next) return;
      this.busy = { id: next, work: this.load(next) };
    }
    do {
      if (this.step()) return;
    } while (this.now() < end);
  }

  /** Loads everything near a place at once. For starting, where a loading screen covers the wait. */
  settle(x: number, z: number): void {
    while (this.busy) this.step();
    for (const id of DISTRICTS) if (this.loaded.has(id) && distanceTo(id, x, z) > UNLOAD_DISTANCE) this.unload(id);
    for (let id = this.nearestWanted(x, z); id; id = this.nearestWanted(x, z)) {
      this.busy = { id, work: this.load(id) };
      while (this.busy) this.step();
    }
  }

  dispose(): void {
    while (this.busy) this.step();
    for (const id of [...this.loaded.keys()]) this.unload(id);
  }

  private unload(id: DistrictId): void {
    this.loaded.get(id)!();
    this.loaded.delete(id);
  }

  /** Does one step. True when the district is finished. */
  private step(): boolean {
    const { id, work } = this.busy!;
    const result = work.next();
    if (!result.done) return false;
    this.loaded.set(id, result.value);
    this.loads += 1;
    this.busy = null;
    return true;
  }

  private nearestWanted(x: number, z: number): DistrictId | null {
    let best: DistrictId | null = null;
    let bestDistance = LOAD_DISTANCE;
    for (const id of DISTRICTS) {
      if (this.loaded.has(id)) continue;
      const d = distanceTo(id, x, z);
      if (d < bestDistance) {
        best = id;
        bestDistance = d;
      }
    }
    return best;
  }
}
