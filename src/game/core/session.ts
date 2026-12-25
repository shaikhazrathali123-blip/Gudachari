import type { RapierRigidBody } from '@react-three/rapier';
import { Euler, Quaternion } from 'three';
import { turned } from '../vehicles/carSim';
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
}

interface PlayerLink {
  capture: () => PlayerSnapshot;
  restore: (p: PlayerSnapshot) => void;
  /** Puts Rhea on her feet without moving the camera angle. */
  stand: (at: { x: number; y: number; z: number }, facing: number) => void;
}

export interface CarLink {
  capture: () => NonNullable<WorldSnapshot['car']>;
  restore: (car: NonNullable<WorldSnapshot['car']>) => void;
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
  car: null as CarLink | null,
  crates: new Map<string, RapierRigidBody>(),
  people: {} as Record<string, PersonNow | undefined>,
};

function standing(level: Level): PlayerSnapshot {
  const [x, y, z] = level.spawn;
  return { x, y, z, yaw: 0, pitch: 0.15, facing: 0, crouch: false };
}

export function captureWorld(): WorldSnapshot | null {
  if (!session.player) return null;
  const crates: WorldSnapshot['crates'] = {};
  for (const [id, body] of session.crates) {
    const p = body.translation();
    const q = body.rotation();
    crates[id] = [p.x, p.y, p.z, q.x, q.y, q.z, q.w];
  }
  const people: WorldSnapshot['people'] = {};
  for (const [id, p] of Object.entries(session.people)) if (p) people[id] = p.walked;
  return { player: session.player.capture(), crates, people, car: session.car?.capture() ?? null };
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
  startCar(level, saved?.car ?? null);
  const start = standing(level);
  if (level.car) Object.assign(start, { yaw: level.car.yaw, pitch: 0.2 });
  const player = { ...(saved?.player ?? start) };
  // At the wheel, she is wherever the car is.
  if (session.car && useGame.getState().driving) Object.assign(player, { x: session.car.drawn.x, y: session.car.drawn.y, z: session.car.drawn.z });
  session.player?.restore(player);
}

function startCar(level: Level, saved: WorldSnapshot['car']): void {
  if (!level.car) return useGame.getState().set({ driving: false });
  const q = turned(level.car.yaw);
  session.car?.restore(saved ?? { at: [...level.car.position, q.x, q.y, q.z, q.w], driving: true });
}

/** For a player who is stuck: the car goes back to its start, or Rhea to a safe place on foot. */
export function returnToStart(driving: boolean): void {
  if (driving) restoreWorld(null);
  else session.player?.restore(standing(session.level));
}

