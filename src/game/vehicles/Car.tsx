'use client';

import { useFrame } from '@react-three/fiber';
import { CuboidCollider, type RapierRigidBody, RigidBody, useBeforePhysicsStep, useRapier } from '@react-three/rapier';
import { useEffect, useMemo, useRef } from 'react';
import { type Group, type MeshStandardMaterial, Object3D, type SpotLight, Vector3 } from 'three';
import { focus } from '../core/focus';
import type { InputManager } from '../core/input';
import { type CarLink, session } from '../core/session';
import { isLive, useGame } from '../core/store';
import type { Level } from '../world/levels';
import { bake, useModels } from '../world/models';
import { Glows } from '../world/Glows';
import { PLAYER } from '../player/playerSim';
import { CAR, CHASSIS, CarSim, PARKED, findExit } from './carSim';

const PAINT = '#1c2c3a';
const LIGHT_POINTS = [
  { at: [-0.6, 0.62, -2.3], size: 1.5, colour: '#ffe9c0' },
  { at: [0.6, 0.62, -2.3], size: 1.5, colour: '#ffe9c0' },
  { at: [-0.62, 0.74, 2.32], size: 0.7, colour: '#ff2010' },
  { at: [0.62, 0.74, 2.32], size: 0.7, colour: '#ff2010' },
] as const;

export function Car({ input, place }: { input: InputManager; place: NonNullable<Level['car']> }) {
  const { world, rapier } = useRapier();
  const nodes = useModels();
  const body = useRef<RapierRigidBody>(null);
  const model = useRef<Group>(null);
  const wheels = useRef<(Group | null)[]>([]);
  const turns = useRef<(Group | null)[]>([]);
  const sim = useRef<CarSim>(null);
  const tail = useRef<MeshStandardMaterial>(null);
  const lamp = useRef<SpotLight>(null);
  const aim = useMemo(() => new Object3D(), []);

  const shapes = useMemo(
    () => ({
      paint: bake(nodes, 'car-paint', [{ model: 'car', only: ['paint'], palette: { paint: PAINT } }]),
      glass: bake(nodes, 'car-glass', [{ model: 'car', only: ['glass'] }]),
      rest: bake(nodes, 'car-rest', [{ model: 'car', without: ['paint', 'glass', 'headlight', 'taillight'] }]),
      head: bake(nodes, 'car-head', [{ model: 'car', only: ['headlight'] }]),
      tail: bake(nodes, 'car-tail', [{ model: 'car', only: ['taillight'] }]),
      wheel: bake(nodes, 'wheel', [{ model: 'wheel' }]),
    }),
    [nodes],
  );

  useEffect(() => {
    const car = new CarSim(world, body.current!);
    sim.current = car;
    lamp.current!.target = aim;
    const drawn = new Vector3();
    const link: CarLink = {
      drawn,
      body: body.current!,
      get speed() {
        return car.speed;
      },
      get yaw() {
        return car.yaw;
      },
      capture() {
        const p = body.current!.translation();
        const q = body.current!.rotation();
        return { at: [p.x, p.y, p.z, q.x, q.y, q.z, q.w], driving: useGame.getState().driving };
      },
      exit: () => findExit(world, new rapier.Capsule(PLAYER.standHalfHeight, PLAYER.radius), body.current!, car.yaw),
      restore({ at, driving }) {
        const [x, y, z, qx, qy, qz, qw] = at as [number, number, number, number, number, number, number];
        car.place(x, y, z, { x: qx, y: qy, z: qz, w: qw });
        // Physics may be paused, so move the picture too.
        const holder = model.current!.parent!;
        holder.position.set(x, y, z);
        holder.quaternion.set(qx, qy, qz, qw);
        drawn.set(x, y, z);
        useGame.getState().set({ driving });
      },
    };
    session.car = link;
    return () => {
      session.car = null;
      useGame.getState().set({ driving: false });
      car.dispose();
      sim.current = null;
    };
  }, [world, rapier, aim]);

  useBeforePhysicsStep(() => sim.current?.step(isLive() && useGame.getState().driving ? input.car : PARKED));

  // After physics (-1) and before the camera (0).
  useFrame(() => {
    const car = sim.current;
    if (!car || !session.car) return;
    model.current!.getWorldPosition(session.car.drawn as Vector3);
    const c = car.controller;
    for (let i = 0; i < 4; i++) {
      const [x, y, z] = CAR.wheels[i]!;
      const hub = turns.current[i]!;
      hub.position.set(x, y - Math.min(0.42, c.wheelSuspensionLength(i) ?? CAR.spring), z);
      hub.rotation.y = i < 2 ? car.steering : 0;
      wheels.current[i]!.rotation.x = c.wheelRotation(i) ?? 0;
    }
    tail.current!.emissiveIntensity = car.braking ? 5 : 1.2;
    lamp.current!.intensity = 130 * (1 - 0.7 * focus.amount);
  }, -0.5);

  const start = place.position as [number, number, number];
  return (
    <RigidBody ref={body} type="dynamic" colliders={false} position={start} rotation={[0, place.yaw, 0]} canSleep={false}>
      <CuboidCollider args={[...CHASSIS.half]} position={[0, CHASSIS.y, 0]} density={0} friction={0.2} />
      <group ref={model}>
        <mesh geometry={shapes.paint} castShadow dispose={null}>
          <meshStandardMaterial vertexColors roughness={0.22} metalness={0.35} />
        </mesh>
        <mesh geometry={shapes.glass} dispose={null}>
          <meshStandardMaterial vertexColors roughness={0.05} metalness={0.2} />
        </mesh>
        <mesh geometry={shapes.rest} dispose={null}>
          <meshStandardMaterial vertexColors roughness={0.5} />
        </mesh>
        <mesh geometry={shapes.head} dispose={null}>
          <meshStandardMaterial color="#fff3d6" emissive="#ffe6b8" emissiveIntensity={3} />
        </mesh>
        <mesh geometry={shapes.tail} dispose={null}>
          <meshStandardMaterial ref={tail} color="#5a0a0a" emissive="#ff1a0a" emissiveIntensity={1.2} />
        </mesh>
        {CAR.wheels.map((_, i) => (
          <group key={i} ref={(g) => void (turns.current[i] = g)}>
            <group ref={(g) => void (wheels.current[i] = g)}>
              <mesh geometry={shapes.wheel} dispose={null}>
                <meshStandardMaterial vertexColors roughness={0.55} />
              </mesh>
            </group>
          </group>
        ))}
        <Glows points={LIGHT_POINTS} />
        <spotLight ref={lamp} position={[0, 0.75, -2.35]} color="#ffe8c4" angle={0.62} penumbra={0.7} distance={48} decay={1.6} />
        <primitive object={aim} position={[0, -0.3, -14]} />
      </group>
    </RigidBody>
  );
}
