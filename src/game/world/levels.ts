import type { LevelId } from '@/content/schema';
import { PIER_BOXES, roadAt } from './pier9';
import { BOXES, type BoxSpec, SPAWN, type Vec3 } from './testArea';

export interface Level {
  id: LevelId;
  boxes: readonly BoxSpec[];
  /** Where the player stands when not in a car, and where a lost player is put back. */
  spawn: Vec3;
  /** The player's car. Missions here begin at the wheel. */
  car: { position: Vec3; yaw: number } | null;
  /** The view behind the title screen. */
  title: { from: Vec3; to: Vec3 } | null;
}

const start = roadAt(14);

export const LEVELS: Record<LevelId, Level> = {
  'test-area': { id: 'test-area', boxes: BOXES, spawn: SPAWN, car: null, title: null },
  'pier-9': {
    id: 'pier-9',
    boxes: PIER_BOXES,
    spawn: [0, 0.05, 5],
    car: { position: [start.x, 0.05, start.z], yaw: start.yaw },
    title: { from: [5.2, 1.5, -20], to: [-1.5, 1.9, 6] },
  },
};
