'use client';

import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect, useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, CircleGeometry, type Group, type Mesh } from 'three';
import { readout } from '../core/readout';
import { isLive, useGame } from '../core/store';
import { type Look, PlayerModel, type PlayerModelHandle } from '../player/PlayerModel';
import { GUARD, type Guard, type LineOfSight, ROUTES, createGuard, isActive, move, provoke, settle, think } from './guardSim';
import { type LifePerson, Ticker, life } from './life';

const UNIFORM: Look = { colours: { coat: '#141a24', trousers: '#0e1117', skin: '#a97c5e', hair: '#0b0d11' }, hair: 'cap' };
const DRAW = 150;
/** A guard who is down gets up once the player has been far away for this long, in seconds. */
const RECOVER = 90;

interface Unit {
  guard: Guard;
  person: LifePerson;
  ticker: Ticker;
  away: number;
}

function makeUnit(index: number): Unit {
  const guard = createGuard(index);
  // The guard itself is the shared record, so other systems always read where he is now.
  const person: LifePerson = Object.assign(guard, {
    id: `guard-${index}`,
    kind: 'guard' as const,
    armed: true,
    push(dx: number, dz: number) {
      guard.x += dx;
      guard.z += dz;
      settle(guard);
      provoke(guard, readout.x, readout.z);
    },
    hurt() {
      if (!isActive(guard)) return;
      if (++guard.hits >= 2) guard.mood = 'down';
      else provoke(guard, readout.x, readout.z);
    },
    arrest() {
      if (guard.mood !== 'down') guard.mood = 'arrested';
    },
  });
  return { guard, person, ticker: new Ticker(8, index / ROUTES.length), away: 0 };
}

/** The sight cone, flat on the floor and pointing north. */
function coneShape(): CircleGeometry {
  const shape = new CircleGeometry(1, 20, Math.PI / 2 - GUARD.halfAngle, GUARD.halfAngle * 2);
  shape.rotateX(-Math.PI / 2);
  return shape;
}

function pathShape(route: (typeof ROUTES)[number]): BufferGeometry {
  const points = new Float32Array(route.flatMap(([x, z]) => [x, 0.12, z]));
  return new BufferGeometry().setAttribute('position', new BufferAttribute(points, 3));
}

export function Guards() {
  const { world, rapier } = useRapier();
  const units = useMemo(() => ROUTES.map((_, i) => makeUnit(i)), []);
  const shapes = useMemo(() => ({ cone: coneShape(), paths: ROUTES.map(pathShape) }), []);
  const bodies = useRef<(Group | null)[]>([]);
  const tilts = useRef<(Group | null)[]>([]);
  const models = useRef<(PlayerModelHandle | null)[]>([]);
  const doubts = useRef<(Mesh | null)[]>([]);
  const alarms = useRef<(Mesh | null)[]>([]);
  const cones = useRef<(Mesh | null)[]>([]);
  const paths = useRef<Group>(null);

  const clear = useMemo<LineOfSight>(() => {
    const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    return (g, p) => {
      const dx = p.x - g.x;
      const dy = p.y + (p.crouching ? 0.7 : 1.4) - (g.y + 1.6);
      const dz = p.z - g.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 0.5) return true;
      ray.origin.x = g.x;
      ray.origin.y = g.y + 1.6;
      ray.origin.z = g.z;
      ray.dir.x = dx / d;
      ray.dir.y = dy / d;
      ray.dir.z = dz / d;
      const hit = world.castRay(ray, d, true, rapier.QueryFilterFlags.ONLY_FIXED);
      return !hit || hit.timeOfImpact > d - 0.3;
    };
  }, [world, rapier]);

  useEffect(() => {
    for (const u of units) {
      u.guard.heard = life.noise.n;
      life.people.set(u.person.id, u.person);
    }
    return () => {
      for (const u of units) life.people.delete(u.person.id);
    };
  }, [units]);

  useEffect(
    () => () => {
      shapes.cone.dispose();
      for (const p of shapes.paths) p.dispose();
    },
    [shapes],
  );

  useFrame((_, delta) => {
    const live = isLive();
    const start = performance.now();
    const dt = Math.min(delta, 0.1);
    if (paths.current) paths.current.visible = life.debug;
    for (let i = 0; i < units.length; i++) {
      const u = units[i]!;
      const g = u.guard;
      const distance = Math.hypot(readout.x - g.x, readout.z - g.z);
      const near = distance < DRAW;
      if (live) {
        const passed = u.ticker.ready(dt);
        if (passed > 0) {
          think(g, readout, life.noise, clear, passed);
          if (g.mood === 'alert' && g.seeing) {
            life.report?.(1, readout.x, readout.z);
            if (distance < GUARD.reach) {
              const { health, set } = useGame.getState();
              if (health > 0) set({ health: Math.max(0, health - GUARD.harm * passed) });
            }
          }
          u.away = isActive(g) || near ? 0 : u.away + passed;
          if (u.away > RECOVER) {
            g.mood = 'calm';
            g.suspicion = g.hits = u.away = 0;
          }
        }
        move(g, dt);
      }
      const body = bodies.current[i];
      if (!body) continue;
      body.visible = near;
      if (!near) continue;
      body.position.set(g.x, g.y, g.z);
      body.rotation.y = g.yaw;
      const down = g.mood === 'down';
      const tilt = tilts.current[i]!;
      tilt.rotation.x = down ? -Math.PI / 2 : 0;
      tilt.position.y = down ? 0.2 : 0;
      if (live) models.current[i]?.animate(g.speed, g.mood === 'arrested', dt);
      doubts.current[i]!.visible = g.mood === 'suspicious';
      alarms.current[i]!.visible = g.mood === 'alert';
      const cone = cones.current[i]!;
      cone.visible = life.debug && isActive(g);
      cone.scale.setScalar(readout.crouching ? GUARD.crouchSight : GUARD.sight);
    }
    if (live) life.aiMs += performance.now() - start;
  });

  return (
    <>
      {units.map((u, i) => (
        <group key={u.person.id} ref={(o) => void (bodies.current[i] = o)} visible={false}>
          <group ref={(o) => void (tilts.current[i] = o)}>
            <PlayerModel look={UNIFORM} ref={(o) => void (models.current[i] = o)} />
          </group>
          <mesh ref={(o) => void (doubts.current[i] = o)} position-y={2.15} visible={false}>
            <octahedronGeometry args={[0.13]} />
            <meshBasicMaterial color="#ffc23d" toneMapped={false} />
          </mesh>
          <mesh ref={(o) => void (alarms.current[i] = o)} position-y={2.2} visible={false}>
            <octahedronGeometry args={[0.2]} />
            <meshBasicMaterial color="#ff3322" toneMapped={false} />
          </mesh>
          <mesh ref={(o) => void (cones.current[i] = o)} geometry={shapes.cone} position-y={0.1} visible={false}>
            <meshBasicMaterial color="#ffd24a" transparent opacity={0.2} depthWrite={false} />
          </mesh>
        </group>
      ))}
      <group ref={paths} visible={false}>
        {shapes.paths.map((shape, i) => (
          <lineLoop key={i} geometry={shape}>
            <lineBasicMaterial color="#4ad2ff" />
          </lineLoop>
        ))}
      </group>
    </>
  );
}
