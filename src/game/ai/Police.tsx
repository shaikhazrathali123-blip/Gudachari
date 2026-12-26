'use client';

import { useFrame } from '@react-three/fiber';
import { CuboidCollider, type RapierRigidBody, RigidBody, useRapier } from '@react-three/rapier';
import { useEffect, useMemo, useRef } from 'react';
import { BoxGeometry, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { readout } from '../core/readout';
import { returnToStart, session } from '../core/session';
import { isLive, useGame } from '../core/store';
import { carGlass, carPaint, carParts } from '../vehicles/materials';
import { GLASS_ORDER, lightWheel, vehicleShapes } from '../vehicles/shapes';
import { SPECS } from '../vehicles/specs';
import { nearestRoad } from '../world/routes';
import { useModels } from '../world/models';
import { CARS, LOSE_SECONDS, SEARCH_RADIUS, type Level, type Sight, clearHeat, heatReadout, newHeat, reportTo, stepHeat } from './heatSim';
import { FULL_AMMO, type LifeCar, Ticker, life } from './life';
import { type Patrol, blockPoint, canCut, drive, newPatrol, place, plan, spawnPoint } from './policeDrive';

/** AI time in the last whole frame, for the debug panel. */
export const aiReadout = { ms: 0 };

const POOL = 4;
const VIEW = 80;
const DIRECT = 40;
/** Cars left further behind than this start again from nearer. */
const LOST = 230;
const HIDDEN_Y = -60;
const HEAL = 4;
const UP = new Vector3(0, 1, 0);
const MESSAGES = { arrested: 'You were arrested', down: 'You were badly hurt', escaped: 'You lost the police' } as const;

function makeLook() {
  const lamp = (colour: string) => new MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0 });
  return {
    body: carParts(),
    paint: carPaint({ police: true, color: '#d3d7d9' }),
    glass: carGlass(),
    wheel: carParts({ wheel: true }),
    head: new MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffe6b8', emissiveIntensity: 3 }),
    tail: new MeshStandardMaterial({ color: '#5a0a0a', emissive: '#ff1a0a', emissiveIntensity: 1.2 }),
    blue: lamp('#1840ff'),
    red: lamp('#ff1420'),
    lamp: new BoxGeometry(0.5, 0.13, 0.26),
  };
}

export function Police() {
  const nodes = useModels();
  const { world, rapier } = useRapier();
  const shapes = useMemo(() => vehicleShapes(nodes, 'saloon'), [nodes]);
  const look = useMemo(makeLook, []);
  // The markings are drawn by the paint itself, so the shape's own colours are left out.
  const [shell, wheels] = useMemo(() => {
    const bare = shapes.paint.clone();
    bare.deleteAttribute('color');
    const wheel = lightWheel();
    return [bare, mergeGeometries(SPECS.saloon.wheels.map(([x, , z]) => wheel.clone().translate(x, SPECS.saloon.wheelRadius, z)))!];
  }, [shapes]);
  useEffect(
    () => () => {
      shell.dispose();
      wheels.dispose();
    },
    [shell, wheels],
  );
  const bodies = useRef<(RapierRigidBody | null)[]>([]);
  const state = useRef<ReturnType<typeof create> | null>(null);
  const flash = useRef(look);

  function create() {
    const cars = Array.from({ length: POOL }, (_, i) => newPatrol(`police-${i}`));
    return {
      heat: newHeat(),
      cars,
      links: cars.map((c): LifeCar => ({ id: c.id, kind: 'police', x: 0, y: 0, z: 0, yaw: 0, speed: 0 })),
      shown: cars.map(() => false),
      decide: new Ticker(8),
      now: { x: 0, y: 0, z: 0, speed: 0, vehicle: null, health: 100, seen: false, nearest: Infinity } as Sight,
      ray: new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }),
      at: new Vector3(),
      turn: new Quaternion(),
      turnN: 0,
      heal: 0,
      time: 0,
      lastX: 0,
      lastZ: 0,
      dirX: 0,
      dirZ: 0,
    };
  }

  useEffect(() => {
    const s = create();
    state.current = s;
    life.report = (level, x, z) => {
      const driving = useGame.getState().driving;
      reportTo(s.heat, level, x, readout.y, z, driving ? (session.car?.id ?? null) : null);
      if (useGame.getState().heat !== s.heat.level) {
        // The time or distance left belongs to the old level until the next decision.
        heatReadout.left = s.heat.level === 1 ? SEARCH_RADIUS : LOSE_SECONDS[s.heat.level as Level];
        useGame.getState().set({ heat: s.heat.level });
      }
    };
    return () => {
      state.current = null;
      life.report = null;
      for (const c of s.cars) life.cars.delete(c.id);
      useGame.getState().set({ heat: 0, health: 100, ammo: FULL_AMMO });
    };
    // The world and the ray class last as long as this component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => Object.values(look).forEach((l) => l.dispose()), [look]);

  /** True when no wall stands between a car and the player, `side` metres to the right of the line. */
  const clear = (c: Patrol, side: number): boolean => {
    const { ray, now } = state.current!;
    const dx = now.x - c.x;
    const dy = now.y - c.y;
    const dz = now.z - c.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 1) return true;
    ray.dir.x = dx / d;
    ray.dir.y = dy / d;
    ray.dir.z = dz / d;
    ray.origin.x = c.x - (dz / d) * side;
    ray.origin.y = c.y + 1.1;
    ray.origin.z = c.z + (dx / d) * side;
    const hit = world.castRay(ray, d, true, rapier.QueryFilterFlags.ONLY_FIXED);
    return !hit || hit.timeOfImpact > d - 0.5;
  };

  const retire = (c: Patrol) => {
    c.active = false;
    c.y = HIDDEN_Y;
    c.route.length = 0;
  };

  const decide = (passed: number) => {
    const s = state.current!;
    const { heat, now, cars } = s;
    const game = useGame.getState();
    // A new game or a loaded save has cleared it.
    if (game.heat === 0 && heat.level > 0) clearHeat(heat);
    now.x = readout.x;
    now.y = readout.y;
    now.z = readout.z;
    now.speed = Math.abs(readout.speed);
    now.vehicle = game.driving ? (session.car?.id ?? null) : null;
    now.health = game.health;
    now.seen = false;
    now.nearest = Infinity;
    const moved = Math.hypot(now.x - s.lastX, now.z - s.lastZ);
    if (moved > 0.4) {
      s.dirX = (now.x - s.lastX) / moved;
      s.dirZ = (now.z - s.lastZ) / moved;
      s.lastX = now.x;
      s.lastZ = now.z;
    }

    const wanted = CARS[heat.level];
    // Off-road spots are out of bounds, unless they are close to a street.
    const byRoad = wanted > 0 && now.y > -1 && nearestRoad(now, true).distance < 30;
    s.turnN = (s.turnN + 1) % POOL;
    for (let i = 0; i < POOL; i++) {
      const c = cars[i]!;
      if (i >= wanted) {
        if (c.active) retire(c);
        continue;
      }
      let d = Math.hypot(c.x - now.x, c.y - now.y, c.z - now.z);
      if (!c.active || d > LOST) {
        const at = spawnPoint(now, i * 3);
        if (!at) continue;
        place(c, at.x, at.y, at.z, 0);
        d = Math.hypot(c.x - now.x, c.y - now.y, c.z - now.z);
      }
      const sees = d < VIEW && clear(c, 0);
      if (sees) now.seen = true;
      if (d < now.nearest && (sees || d < 3)) now.nearest = d;
      // A roadblock joins the chase once the player is upon it or has gone past.
      if (c.blocking && (d < 25 || (c.x - now.x) * s.dirX + (c.z - now.z) * s.dirZ < -15)) c.blocking = false;
      c.direct = sees && !c.blocking && byRoad && d < DIRECT && canCut(c) && clear(c, 1.2) && clear(c, -1.2);
      if (!c.direct && !c.blocking && i === s.turnN) plan(c, heat);
    }

    // The last two cars wait across the road ahead, moved there only while far out of sight.
    const [a, b] = [cars[2]!, cars[3]!];
    const far = (c: Patrol) => c.active && !c.blocking && Math.hypot(c.x - now.x, c.z - now.z) > VIEW;
    if (heat.level === 3 && heat.unseen < 3 && now.speed > 5 && now.y > -1 && far(a) && far(b)) {
      const at = blockPoint(now, s.dirX, s.dirZ);
      if (at) {
        const alongX = at.yaw === 0;
        [a, b].forEach((c, n) => {
          const off = n ? 2.5 : -2.5;
          place(c, at.x + (alongX ? 0 : off), at.y, at.z + (alongX ? off : 0), at.yaw);
          c.blocking = true;
        });
      }
    }

    const event = stepHeat(heat, now, passed);
    if (event) {
      heatReadout.message.n++;
      heatReadout.message.text = MESSAGES[event];
      if (event !== 'escaped') {
        cars.forEach(retire);
        game.set({ heat: 0, health: 100 });
        returnToStart(game.driving);
        return;
      }
    }
    heatReadout.seen = now.seen;
    heatReadout.left =
      heat.level === 1 ? Math.max(0, SEARCH_RADIUS - Math.hypot(now.x - heat.x, now.z - heat.z)) : Math.max(0, LOSE_SECONDS[heat.level as Level] - heat.unseen);
    if (game.heat !== heat.level) game.set({ heat: heat.level });

    s.heal = heat.level === 0 && game.health < 100 ? s.heal + passed : 0;
    if (s.heal >= 0.5) {
      game.set({ health: Math.min(100, game.health + HEAL * s.heal) });
      s.heal = 0;
    }
  };

  useFrame((_, frame) => {
    aiReadout.ms = life.aiMs;
    life.aiMs = 0;
    life.debug = useGame.getState().debug;
    const s = state.current;
    if (!s || !isLive()) return;
    const began = performance.now();
    const dt = Math.min(frame, 0.05);
    const passed = s.decide.ready(dt);
    if (passed) decide(passed);

    s.time += dt;
    const blue = s.time % 0.5 < 0.25;
    flash.current.blue.emissiveIntensity = blue ? 6 : 0.1;
    flash.current.red.emissiveIntensity = blue ? 0.1 : 6;

    for (let i = 0; i < POOL; i++) {
      const c = s.cars[i]!;
      const body = bodies.current[i];
      if (!body) continue;
      if (c.active) {
        // Cars with a lower number go first, so two cannot wait for each other.
        let gap = Infinity;
        for (let j = 0; j < i; j++) {
          const o = s.cars[j]!;
          const ahead = -Math.sin(c.yaw) * (o.x - c.x) - Math.cos(c.yaw) * (o.z - c.z);
          if (o.active && ahead > 0) gap = Math.min(gap, Math.hypot(o.x - c.x, o.z - c.z));
        }
        // readout holds this frame's place for the player.
        drive(c, readout, gap, dt);
        const link = s.links[i]!;
        link.x = c.x;
        link.y = c.y;
        link.z = c.z;
        link.yaw = c.yaw;
        link.speed = c.speed;
      }
      if (c.active !== s.shown[i]) {
        s.shown[i] = c.active;
        if (c.active) life.cars.set(c.id, s.links[i]!);
        else life.cars.delete(c.id);
      } else if (!c.active) continue;
      s.at.set(c.x, c.y, c.z);
      s.turn.setFromAxisAngle(UP, c.yaw);
      const p = body.translation();
      // A jump, not a drive, must not sweep other cars along.
      if (Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) > 5) {
        body.setTranslation(s.at, true);
        body.setRotation(s.turn, true);
      }
      body.setNextKinematicTranslation(s.at);
      body.setNextKinematicRotation(s.turn);
    }
    life.aiMs += performance.now() - began;
  });

  return (
    <>
      {Array.from({ length: POOL }, (_, i) => (
        <RigidBody key={i} ref={(b) => void (bodies.current[i] = b)} type="kinematicPosition" colliders={false} position={[i * 8, HIDDEN_Y, 0]}>
          <CuboidCollider args={[0.86, 0.4, 2.2]} position={[0, 0.74, 0]} friction={0.2} />
          <group dispose={null}>
            <mesh geometry={shell} material={look.paint} castShadow />
            <mesh geometry={shapes.glass} material={look.glass} renderOrder={GLASS_ORDER} />
            <mesh geometry={shapes.rest} material={look.body} />
            <mesh geometry={wheels} material={look.wheel} />
            <mesh geometry={shapes.head} material={look.head} />
            <mesh geometry={shapes.tail} material={look.tail} />
            <mesh geometry={look.lamp} material={look.blue} position={[-0.27, 1.5, 0.1]} />
            <mesh geometry={look.lamp} material={look.red} position={[0.27, 1.5, 0.1]} />
          </group>
        </RigidBody>
      ))}
    </>
  );
}
