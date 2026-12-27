'use client';

import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import type { BufferGeometry, Group } from 'three';
import type { Character } from '@/content/schema';
import { damp } from '../core/cameraRig';
import { type Nodes, at, bake, useModels } from '../world/models';

export interface PlayerModelHandle {
  /** `turning` is for someone who steers: radians a second, and radians still to go. */
  animate: (speed: number, crouching: boolean, dt: number, turning?: { rate: number; ahead: number }) => void;
  /** Leaves out what cannot be seen from far away. */
  simplify?: (far: boolean) => void;
  /** Height of the eyes above the ground. */
  eyes?: number;
}

export type Look = Pick<Character, 'colours' | 'hair'>;

const RHEA: Look = { colours: { coat: '#4a3b30', trousers: '#1b1f26', skin: '#b98b6d', hair: '#1f1714' }, hair: 'tied' };

const HIP = 0.86;
const KNEE = 0.43;
const SHOULDER = { x: 0.2, y: 0.415 } as const;

const key = (l: Look) => `${l.hair}-${Object.values(l.colours).join('')}`;

/** A person who only stands. The whole body is one shape, which keeps crowds cheap to draw. */
export function standingPerson(nodes: Nodes, look: Look): BufferGeometry {
  const palette = { ...look.colours };
  const side = (s: number) => [
    { model: 'arm', matrix: at(s * SHOULDER.x, HIP + SHOULDER.y, 0).multiply(at(0, 0, 0).makeRotationZ(s * 0.09)), palette },
    { model: 'thigh', matrix: at(s * 0.1, HIP, 0), palette },
    { model: 'shin', matrix: at(s * 0.1, HIP - KNEE, 0), palette },
  ];
  return bake(nodes, `standing-${key(look)}`, [
    { model: 'upper', matrix: at(0, HIP, 0), palette },
    { model: `hair-${look.hair}`, matrix: at(0, HIP, 0), palette },
    ...side(-1),
    ...side(1),
  ]);
}

/** A person who walks. Made in Blender, moved here at the hips, knees and shoulders. */
export const PlayerModel = forwardRef<PlayerModelHandle, { look?: Look }>(function PlayerModel({ look = RHEA }, ref) {
  const nodes = useModels();
  const shapes = useMemo(() => {
    const palette = { ...look.colours };
    const part = (name: string, models: string[]) => bake(nodes, `${name}-${key(look)}`, models.map((model) => ({ model, palette })));
    return {
      upper: part('upper', ['upper', `hair-${look.hair}`]),
      arm: part('arm', ['arm']),
      thigh: part('thigh', ['thigh']),
      shin: part('shin', ['shin']),
    };
  }, [nodes, look]);

  const upper = useRef<Group>(null);
  const legL = useRef<Group>(null);
  const legR = useRef<Group>(null);
  const shinL = useRef<Group>(null);
  const shinR = useRef<Group>(null);
  const armL = useRef<Group>(null);
  const armR = useRef<Group>(null);
  const pose = useRef({ stride: 0, swing: 0, crouch: 0 });

  useImperativeHandle(ref, () => ({
    animate(speed, crouching, dt) {
      const p = pose.current;
      // The stride follows distance covered, so feet do not slide more at one frame rate than another.
      p.stride = (p.stride + speed * dt * 3.4) % (Math.PI * 2);
      p.swing = damp(p.swing, Math.min(0.7, speed * 0.2), 10, dt);
      p.crouch = damp(p.crouch, crouching ? 1 : 0, 14, dt);
      const swing = Math.sin(p.stride) * p.swing;
      const bend = p.crouch * 1.15;
      upper.current!.position.y = HIP - p.crouch * 0.43 + Math.abs(Math.cos(p.stride)) * p.swing * 0.05;
      upper.current!.rotation.x = -p.crouch * 0.45 - p.swing * 0.1;
      upper.current!.rotation.y = -swing * 0.12;
      legL.current!.rotation.x = swing + bend;
      legR.current!.rotation.x = -swing + bend;
      shinL.current!.rotation.x = -bend * 1.9 - Math.max(0, -swing) * 1.1;
      shinR.current!.rotation.x = -bend * 1.9 - Math.max(0, swing) * 1.1;
      legL.current!.position.y = legR.current!.position.y = upper.current!.position.y;
      armL.current!.rotation.x = -swing * 0.9 + p.crouch * 0.5;
      armR.current!.rotation.x = swing * 0.9 + p.crouch * 0.5;
    },
  }));

  const leg = (hip: typeof legL, knee: typeof shinL, x: number) => (
    <group ref={hip} position={[x, HIP, 0]}>
      <Part shape={shapes.thigh} />
      <group ref={knee} position-y={-KNEE}>
        <Part shape={shapes.shin} />
      </group>
    </group>
  );

  return (
    <group>
      <group ref={upper} position-y={HIP}>
        <Part shape={shapes.upper} />
        <group ref={armL} position={[-SHOULDER.x, SHOULDER.y, 0]} rotation-z={-0.07}>
          <Part shape={shapes.arm} />
        </group>
        <group ref={armR} position={[SHOULDER.x, SHOULDER.y, 0]} rotation-z={0.07}>
          <Part shape={shapes.arm} />
        </group>
      </group>
      {leg(legL, shinL, -0.1)}
      {leg(legR, shinR, 0.1)}
    </group>
  );
});

function Part({ shape }: { shape: BufferGeometry }) {
  return (
    <mesh geometry={shape} castShadow dispose={null}>
      <meshStandardMaterial vertexColors roughness={0.62} />
    </mesh>
  );
}
