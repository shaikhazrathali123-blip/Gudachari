import type { RapierRigidBody } from '@react-three/rapier';
import { Euler, Quaternion } from 'three';
import { FULL_AMMO } from '../ai/life';
import { turned } from '../vehicles/carSim';
import type { VehicleKind } from '../vehicles/specs';
import { LEVELS, type Level } from '../world/levels';
import type { WorldSnapshot } from './saves';
import { useGame } from './store';

type PlayerSnapshot = WorldSnapshot['player'];

export interface PersonNow {
  x: number;
  z: number;
  /** Metres walked along their path. */
  walked: number;
  arrived: boolean;
  /** Height of the eyes. */
  eyes?: number;
}

interface PlayerLink {
  capture: () => PlayerSnapshot;
  restore: (p: PlayerSnapshot) => void;
  /** Puts Rhea on her feet without moving the camera angle. */
  stand: (at: { x: number; y: number; z: number }, facing: number) => void;
}

export interface CarLink {
  readonly id: string;
  readonly kind: VehicleKind;
  capture: () => WorldSnapshot['vehicles'][string];
  restore: (saved: WorldSnapshot['vehicles'][string]) => void;
  /** From 0 to 1. */
  readonly damage: number;
  /** Where the car is drawn this frame. */
  readonly drawn: { x: number; y: number; z: number };
  readonly body: RapierRigidBody;
  readonly speed: number;
  readonly yaw: number;
  /** A free place beside the car to step out to. */
  exit: () => { x: number; y: number; z: number } | null;
}

/** The moving parts of the running world, so saves can read them and put them back. */
export const session = {
  level: LEVELS['pier-9'] as Level,
  player: null as PlayerLink | null,
  /** Every vehicle in this place, by id. */
  vehicles: new Map<string, CarLink>(),
  /** The vehicle being driven, or the last one driven. */
  car: null as CarLink | null,
  /** Finishes loading everything near a place at once. Set by places that load in parts. */
  settle: null as ((x: number, z: number) => void) | null,
  crates: new Map<string, RapierRigidBody>(),
  people: {} as Record<string, PersonNow | undefined>,
  /** Where a failed mission goes back to. */
  checkpoint: null as WorldSnapshot | null,
};

/** On foot at the start point of a place. */
export function standing(level: Level): PlayerSnapshot {
  const [x, y, z] = level.spawn;
  return { x, y, z, yaw: 0, pitch: 0.15, facing: 0, crouch: false };
}

export function captureWorld(): WorldSnapshot | null {
  // After a failure, saves already hold the checkpoint, so reloading the page cannot avoid going back.
  if (useGame.getState().panel === 'failed' && session.checkpoint) return session.checkpoint;
  if (!session.player) return null;
  const crates: WorldSnapshot['crates'] = {};
  for (const [id, body] of session.crates) {
    const p = body.translation();
    const q = body.rotation();
    crates[id] = [p.x, p.y, p.z, q.x, q.y, q.z, q.w];
  }
  const people: WorldSnapshot['people'] = {};
  for (const [id, p] of Object.entries(session.people)) if (p) people[id] = p.walked;
  const vehicles: WorldSnapshot['vehicles'] = {};
  for (const [id, link] of session.vehicles) vehicles[id] = link.capture();
  const { driving, marker } = useGame.getState();
  return { player: session.player.capture(), crates, people, vehicles, driving: driving ? (session.car?.id ?? null) : null, marker };
}

/** Puts the world back as saved, or to its starting state. People are placed by startCase, before they appear. */
export function restoreWorld(saved: WorldSnapshot | null): void {
  const { level } = session;
  for (const box of level.boxes) {
    const body = session.crates.get(box.id);
    if (!body) continue;
    const q = new Quaternion().setFromEuler(new Euler(...box.rotation));
    const [x, y, z, qx, qy, qz, qw] = saved?.crates[box.id] ?? [...box.position, q.x, q.y, q.z, q.w];
    body.setTranslation({ x: x!, y: y!, z: z! }, true);
    body.setRotation({ x: qx!, y: qy!, z: qz!, w: qw! }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }
  startVehicles(level, saved);
  useGame.getState().set({ marker: saved?.marker ?? null, heat: 0, health: 100, ammo: FULL_AMMO });
  const start = standing(level);
  if (level.vehicles[0]) Object.assign(start, { yaw: level.vehicles[0].yaw, pitch: 0.2 });
  const player = { ...(saved?.player ?? start) };
  // At the wheel, she is wherever the car is.
  if (session.car && useGame.getState().driving) Object.assign(player, { x: session.car.drawn.x, y: session.car.drawn.y, z: session.car.drawn.z });
  session.settle?.(player.x, player.z);
  session.player?.restore(player);
}

/** Puts every vehicle where it was saved, or at its start, and Rhea at the wheel of the right one. */
function startVehicles(level: Level, saved: WorldSnapshot | null): void {
  for (const v of level.vehicles) {
    const q = turned(v.yaw);
    session.vehicles.get(v.id)?.restore(saved?.vehicles[v.id] ?? { at: [...v.position, q.x, q.y, q.z, q.w], damage: 0 });
  }
  const first = level.vehicles[0]?.id ?? null;
  const wheel = saved ? saved.driving : first;
  session.car = session.vehicles.get(wheel ?? first ?? '') ?? null;
  useGame.getState().set({ driving: wheel !== null && session.car !== null });
}

/** For a player who is stuck: the car goes back to its start, or Rhea to a safe place on foot. */
export function returnToStart(driving: boolean): void {
  if (driving) restoreWorld(null);
  else session.player?.restore(standing(session.level));
}

