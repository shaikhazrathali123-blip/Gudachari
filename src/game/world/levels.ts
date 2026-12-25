import type { LevelId } from '@/content/schema';
import type { VehicleSpawn } from '../vehicles/specs';
import { CITY_BOXES } from './city';
import { PIER_BOXES, roadAt } from './pier9';
import { BOXES, type BoxSpec, SPAWN, type Vec3 } from './testArea';

export interface Level {
  id: LevelId;
  boxes: readonly BoxSpec[];
  /** Where the player stands when not in a car, and where a lost player is put back. */
  spawn: Vec3;
  /** Vehicles to drive. Where there are any, play begins at the wheel of the first. */
  vehicles: readonly VehicleSpawn[];
  /** The view behind the title screen. */
  title: { from: Vec3; to: Vec3 } | null;
}

const start = roadAt(14);

export const LEVELS: Record<LevelId, Level> = {
  'test-area': { id: 'test-area', boxes: BOXES, spawn: SPAWN, vehicles: [], title: null },
  'pier-9': {
    id: 'pier-9',
    boxes: PIER_BOXES,
    spawn: [0, 0.05, 5],
    vehicles: [{ id: 'car', kind: 'saloon', position: [start.x, 0.05, start.z], yaw: start.yaw }],
    title: { from: [5.2, 1.5, -20], to: [-1.5, 1.9, 6] },
  },
  // Only what always exists. Districts come and go with distance, and are in DISTRICT_BOXES. The hill is TERRAIN.
  city: {
    id: 'city',
    boxes: CITY_BOXES,
    spawn: [6.8, 0.05, 97],
    vehicles: [
      { id: 'car', kind: 'saloon', position: [2.5, 0.05, 88], yaw: Math.PI },
      { id: 'van', kind: 'van', position: [-3.4, 0.05, 104], yaw: Math.PI },
      { id: 'coupe', kind: 'coupe', position: [3.4, 0.05, 116], yaw: Math.PI },
    ],
    title: null,
  },
};
