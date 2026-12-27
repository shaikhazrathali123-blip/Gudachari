'use client';

import { useFrame } from '@react-three/fiber';
import {
  CapsuleCollider,
  type RapierRigidBody,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
} from '@react-three/rapier';
import { forwardRef, Suspense, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { AdditiveBlending, CanvasTexture, type Group, type Sprite, Vector3 } from 'three';
import { useShallow } from 'zustand/react/shallow';
import type { CaseContent } from '@/content';
import type { Character, Spot } from '@/content/schema';
import { damp } from '../core/cameraRig';
import { focus } from '../core/focus';
import { night } from '../core/night';
import { readout } from '../core/readout';
import { type PersonNow, session } from '../core/session';
import { focusChime } from '../core/sound';
import { shot } from '../core/shot';
import { type Target, isLive, useGame, useSettings } from '../core/store';
import { FOCUS_RANGE, REACH } from '../investigation/reach';
import { PlayerModel, type PlayerModelHandle, standingPerson } from '../player/PlayerModel';
import { RealPerson } from '../player/RealPerson';
import { PLAYER, TIME_STEP } from '../player/playerSim';
import { ASSETS } from '../world/assets';
import { NightGhost } from '../world/NightGhost';
import { useModels } from '../world/models';
import { openSpot, useCase } from './caseStore';
import { type TickWorld, cluesInWorld, currentObjective, holds, peopleNow, spotsNow } from './engine';

const CHEST = 1.1;
const HEIGHT = PLAYER.standHalfHeight + PLAYER.radius;
const PERSON_SPEED = 1.6;
const TICK_SECONDS = 0.1;
const CHIME_SECONDS = 1.6;

/** Everything the current case adds to the world. */
export function CaseWorld() {
  const content = useCase((s) => s.content);
  const round = useCase((s) => s.round);
  return content && <CaseThings key={round} content={content} />;
}

function CaseThings({ content }: { content: CaseContent }) {
  const visible = useCase(useShallow((s) => cluesInWorld(content, s.state)));
  const examined = useCase(useShallow((s) => s.state.clues.filter((id) => content.clues[id]!.stays)));
  const props = useCase(useShallow((s) => content.mission.props.map((p) => holds(s.state, p.when))));
  const spots = useCase(useShallow((s) => spotsNow(content, s.state)));
  const rebuilding = useGame((s) => s.panel === 'night');
  // As text, so that this is only drawn again when somebody comes, goes or moves.
  const places = useCase((s) => JSON.stringify(peopleNow(content, s.state).map((p) => [p.id, p.position, p.facing])));
  const people = useMemo(
    () => (JSON.parse(places) as [string, Character['position'], number][]).map(([id, position, facing]): Character => ({ ...content.characters[id]!, position, facing })),
    [content, places],
  );
  const glow = useGlowTexture();
  return (
    <>
      {content.mission.props.map((p, i) => {
        if (!props[i]) return null;
        const { Model } = ASSETS[p.model]!;
        return (
          <group key={i} position={p.position} rotation-y={p.rotation}>
            <Model />
          </group>
        );
      })}
      {[...visible, ...examined].map((id) => {
        const clue = content.clues[id]!;
        const { Model, rest } = ASSETS[clue.model]!;
        return (
          <group key={id} position={clue.position}>
            {/* Some clues are already part of something bigger in the scene. */}
            {clue.drawn && (
              <group rotation={rest}>
                <Model />
              </group>
            )}
            {visible.includes(id) && <Glow texture={glow} size={0.9} />}
          </group>
        );
      })}
      {people.map((c) => (
        <Person key={`${c.id} ${c.position}`} character={c} glow={glow} />
      ))}
      {spots.map((spot) => (
        <group key={spot.id} position={spot.position}>
          <Glow texture={glow} size={1.3} y={0} />
        </group>
      ))}
      {rebuilding && (
        <Suspense fallback={null}>
          <NightGhost />
        </Suspense>
      )}
      <Director content={content} people={people} visible={visible} spots={spots} />
    </>
  );
}

function useGlowTexture() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,214,120,0.9)');
    g.addColorStop(0.35, 'rgba(240,180,80,0.35)');
    g.addColorStop(1, 'rgba(240,180,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new CanvasTexture(canvas);
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

const at = new Vector3();

/** The Focus marker. Stronger when closer. */
function Glow({ texture, size, y = 0.1 }: { texture: CanvasTexture; size: number; y?: number }) {
  const sprite = useRef<Sprite>(null);
  const bright = useSettings((s) => s.brightFocus);
  useFrame(() => {
    const s = sprite.current!;
    s.getWorldPosition(at);
    const distance = Math.hypot(at.x - readout.x, at.y - readout.y, at.z - readout.z);
    const near = Math.max(0, 1 - distance / FOCUS_RANGE);
    const strength = near > 0 && !night.on ? (bright ? 1 : 0.35 + 0.65 * near) : 0;
    s.material.opacity = focus.amount * strength;
    s.visible = s.material.opacity > 0.01;
  });
  return (
    <sprite ref={sprite} position-y={y} scale={bright ? size * 1.8 : size} visible={false}>
      <spriteMaterial map={texture} blending={AdditiveBlending} depthWrite={false} depthTest={!bright} fog={false} transparent />
    </sprite>
  );
}

interface Route {
  length: number;
  /** Writes the place `walked` metres along the path into `out`, and returns the direction faced there. */
  place: (walked: number, out: PersonNow) => number;
}

function makeRoute(c: Character): Route {
  const points = c.path ?? [[c.position[0], c.position[2]] as [number, number]];
  const parts = points.slice(1).map((to, i) => {
    const from = points[i]!;
    return { from, to, length: Math.hypot(to[0] - from[0], to[1] - from[1]) };
  });
  const length = parts.reduce((sum, p) => sum + p.length, 0);
  return {
    length,
    place(walked, out) {
      out.walked = Math.min(walked, length);
      out.arrived = length > 0 && out.walked >= length;
      let left = out.walked;
      let facing = c.facing;
      [out.x, out.z] = points[0]!;
      for (const { from, to, length: l } of parts) {
        const t = Math.min(1, left / l);
        out.x = from[0] + (to[0] - from[0]) * t;
        out.z = from[1] + (to[1] - from[1]) * t;
        facing = Math.atan2(from[0] - to[0], from[1] - to[1]);
        left -= l;
        if (left <= 0) break;
      }
      return facing;
    },
  };
}

function Person({ character, glow }: { character: Character; glow: CanvasTexture }) {
  const body = useRef<RapierRigidBody>(null);
  const facing = useRef<Group>(null);
  const model = useRef<PlayerModelHandle>(null);
  const motion = useRef({ speed: 0, facing: character.facing, attempts: 0 });
  const route = useMemo(() => makeRoute(character), [character]);
  const [now, start] = useMemo(() => {
    const person: PersonNow = { x: 0, z: 0, walked: session.people[character.id]?.walked ?? 0, arrived: false };
    return [person, route.place(person.walked, person)];
  }, [character, route]);

  useEffect(() => {
    session.people[character.id] = now;
    motion.current.attempts = useCase.getState().state.run.attempts;
    motion.current.facing = start;
  }, [character, now, start]);

  useBeforePhysicsStep(() => {
    const { content, state } = useCase.getState();
    const objective = content && currentObjective(content, state);
    const m = motion.current;
    m.speed = 0;
    if (objective?.type !== 'tail' || objective.target !== character.id) return;
    if (state.run.attempts !== m.attempts) {
      m.attempts = state.run.attempts;
      m.facing = route.place(0, now);
      body.current!.setTranslation({ x: now.x, y: 0, z: now.z }, true);
      return;
    }
    if (!state.run.engaged || now.arrived) return;
    m.speed = PERSON_SPEED;
    m.facing = route.place(now.walked + PERSON_SPEED * TIME_STEP, now);
    body.current!.setNextKinematicTranslation({ x: now.x, y: 0, z: now.z });
  });

  useFrame((_, dt) => {
    // The camera may be on them while a screen is open.
    if (!isLive() && !shot.current) return;
    const m = motion.current;
    now.eyes = model.current?.eyes;
    // People who are waiting turn towards Riya when she comes close.
    const dx = now.x - readout.x;
    const dz = now.z - readout.z;
    const near = !character.path && Boolean(character.dialogue) && Math.hypot(dx, dz) < 3.2;
    const turn = (near ? Math.atan2(dx, dz) : m.facing) - facing.current!.rotation.y;
    const shortest = Math.atan2(Math.sin(turn), Math.cos(turn));
    facing.current!.rotation.y += shortest - damp(shortest, 0, character.path ? 8 : 4, dt);
    // Beyond this, eyelashes and a person's own shadow are smaller than a pixel or lost in the rain.
    model.current?.simplify?.(Math.hypot(dx, dz) > FAR_PERSON);
    model.current?.animate(m.speed, false, dt);
  });

  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[now.x, 0, now.z]}>
      <CapsuleCollider args={[PLAYER.standHalfHeight, PLAYER.radius]} position={[0, HEIGHT, 0]} />
      <group ref={facing} rotation-y={start}>
        {character.model ? (
          // Waits alone. Without this, a person still loading would hide the whole world, Riya included.
          <Suspense fallback={null}>
            <RealPerson ref={model} who={character.model} />
          </Suspense>
        ) : character.path ? (
          <PlayerModel ref={model} look={character} />
        ) : (
          <Standing ref={model} character={character} />
        )}
      </group>
      <Glow texture={glow} size={2.4} y={1} />
    </RigidBody>
  );
}

/** Someone who stays in one place: one draw call, with slow breathing. */
const Standing = forwardRef<PlayerModelHandle, { character: Character }>(function Standing({ character }, ref) {
  const nodes = useModels();
  const group = useRef<Group>(null);
  const time = useRef(character.position[0]);
  useImperativeHandle(ref, () => ({
    animate(_speed, _crouching, dt) {
      time.current += dt;
      group.current!.scale.y = 1 + 0.004 * Math.sin(time.current * 1.7);
      group.current!.rotation.z = 0.008 * Math.sin(time.current * 0.6);
    },
  }));
  return (
    <group ref={group}>
      <mesh geometry={standingPerson(nodes, character)} castShadow dispose={null}>
        <meshStandardMaterial vertexColors roughness={0.6} />
      </mesh>
    </group>
  );
});

const forward = new Vector3();
const FAR_PERSON = 22;
/** How close to the middle of the car Riya must be to get in, and how slow it must be to get out. */
const CAR_REACH = 2.9;
const CAR_STOPPED = 1.5;

/** Runs the mission rules ten times a second, finds what can be interacted with, and plays the Focus chime. */
function Director({ content, people, visible, spots }: { content: CaseContent; people: Character[]; visible: string[]; spots: Spot[] }) {
  const { world, rapier } = useRapier();
  const clock = useRef({ tick: 0, chime: 0 });
  const tools = useMemo(
    () => ({
      ray: new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }),
      now: { player: { x: 0, y: 0, z: 0 }, people: session.people } satisfies TickWorld,
    }),
    [rapier],
  );

  const things = useMemo(
    () => [
      ...visible.map((id) => {
        const [x, y, z] = content.clues[id]!.position!;
        return { kind: 'clue' as const, id, x, y, z };
      }),
      ...spots.map(({ id, position: [x, y, z] }) => ({ kind: 'spot' as const, id, x, y, z })),
      ...people
        .filter((c) => c.dialogue)
        .map((c) => ({ kind: 'person' as const, id: c.id, x: c.position[0], y: CHEST, z: c.position[2] })),
    ],
    [content, people, visible, spots],
  );

  /** True when no wall stands between Riya's chest and the thing. */
  const canReach = (t: { x: number; y: number; z: number }, distance: number): boolean => {
    const { ray } = tools;
    ray.origin.x = readout.x;
    ray.origin.y = readout.y + (readout.crouching ? 0.6 : CHEST);
    ray.origin.z = readout.z;
    ray.dir.x = (t.x - ray.origin.x) / distance;
    ray.dir.y = (t.y - ray.origin.y) / distance;
    ray.dir.z = (t.z - ray.origin.z) / distance;
    const hit = world.castRay(ray, distance, true, rapier.QueryFilterFlags.ONLY_FIXED);
    return !hit || hit.timeOfImpact > distance - 0.3;
  };

  useFrame(({ camera }, dt) => {
    const c = clock.current;
    if (!isLive()) return;
    c.tick += dt;
    c.chime = focus.held ? c.chime - dt : 0;
    if (c.tick < TICK_SECONDS) return;

    tools.now.player.x = readout.x;
    tools.now.player.y = readout.y;
    tools.now.player.z = readout.z;
    tools.now.people = session.people;
    useCase.getState().dispatch({ type: 'tick', dt: c.tick, world: tools.now });
    c.tick = 0;

    camera.getWorldDirection(forward);
    const flat = Math.hypot(forward.x, forward.z) || 1;
    let best: Target | null = null;
    let bestScore = Infinity;
    let nearest = FOCUS_RANGE;
    let pan = 0;
    const { driving } = useGame.getState();
    const { car } = session;
    if (car && driving && Math.abs(car.speed) < CAR_STOPPED) best = { kind: 'car', id: car.id };
    if (!driving) for (const v of session.vehicles.values()) {
      const distance = Math.hypot(v.drawn.x - readout.x, v.drawn.z - readout.z);
      if (distance < CAR_REACH && distance < bestScore && Math.abs(v.drawn.y - readout.y) < 2) {
        best = { kind: 'car', id: v.id };
        bestScore = distance;
      }
    }
    if (!driving) for (const t of things) {
      const dx = t.x - readout.x;
      const dz = t.z - readout.z;
      const ground = Math.hypot(dx, dz);
      const chest = readout.y + (readout.crouching ? 0.6 : CHEST);
      const distance = Math.hypot(ground, t.y - chest);
      if (distance < nearest) {
        nearest = distance;
        pan = (dz * forward.x - dx * forward.z) / (flat * (ground || 1));
      }
      // Prefer what the camera points at when several things are close together.
      const ahead = (dx * forward.x + dz * forward.z) / (flat * (ground || 1));
      const score = distance - ahead;
      // Spots are often on top of something solid, so nothing is checked in between.
      if (distance <= REACH && score < bestScore && (t.kind === 'spot' || canReach(t, distance))) {
        best = t;
        bestScore = score;
      }
    }

    if (focus.held && c.chime <= 0 && nearest < FOCUS_RANGE) {
      c.chime = CHIME_SECONDS;
      focusChime(pan, 1 - nearest / FOCUS_RANGE);
    }

    // Looking at the scene with Focus is enough to start thinking about it.
    const near = !driving && focus.held && spots.find((x) => x.focus && Math.hypot(x.position[0] - readout.x, x.position[2] - readout.z) <= REACH);
    if (near) return openSpot(near);

    const game = useGame.getState();
    const meter = readMeter(content);
    if (game.target?.id !== best?.id || game.meter !== meter) {
      game.set({ target: best && { kind: best.kind, id: best.id }, meter });
    }
  });
  return null;
}

function readMeter(content: CaseContent): string | null {
  const { state } = useCase.getState();
  const o = currentObjective(content, state);
  const { engaged, elapsed } = state.run;
  if (o?.type === 'timer') return engaged ? `${Math.ceil(o.seconds - elapsed)} seconds left` : null;
  if (o?.type === 'escape') return elapsed > 0 ? `Clear in ${Math.ceil(o.seconds - elapsed)}` : 'Still in the search area';
  if (o?.type === 'tail') {
    const target = session.people[o.target];
    if (!target) return null;
    const d = Math.hypot(target.x - readout.x, target.z - readout.z);
    const advice = d < o.min ? ', too close' : d > o.max ? (engaged ? ', too far' : ', get closer') : '';
    return `${Math.round(d)} metres${advice}`;
  }
  return null;
}
