'use client';

import { useFrame } from '@react-three/fiber';
import { CuboidCollider, type RapierRigidBody, RigidBody } from '@react-three/rapier';
import { useEffect, useMemo, useRef } from 'react';
import { BoxGeometry, Color, type InstancedMesh, Object3D, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { readout } from '../core/readout';
import { session } from '../core/session';
import { isLive, useGame } from '../core/store';
import { vehicleShapes } from '../vehicles/shapes';
import { CAR_WHEEL_RADIUS, SPECS } from '../vehicles/specs';
import { NODES, heightAt } from '../world/city';
import { bake, useModels } from '../world/models';
import { MAX_TRAFFIC, Ticker, life } from './life';
import { STREETS, TrafficSim, hasLights, lightAt } from './trafficSim';

const SPEC = SPECS.saloon;
const PAINTS = ['#7a1f1c', '#1f3d5c', '#b9b4a6', '#23262a', '#3e5a41', '#c08a2e', '#6d7f8c', '#4a2c48'].map((c) => new Color(c));
const LIGHT_COLOURS = { green: new Color('#25ff7a'), amber: new Color('#ffb020'), red: new Color('#ff2a1a') };
const LIGHT_HEIGHTS = { green: 2.75, amber: 3.05, red: 3.35 };
const MAX_POLES = 24;
const LIGHTS_NEAR = 110;
/** Where cars that are not in use wait. */
const AWAY = -200;

const at = new Object3D();
at.rotation.order = 'YXZ';
const wheel = new Object3D();
wheel.rotation.order = 'YXZ';
const viewer = { x: 0, z: 0, yaw: 0 };

export function Traffic() {
  const nodes = useModels();
  const sim = useMemo(() => new TrafficSim(), []);
  const lightTick = useMemo(() => new Ticker(5), []);
  const bodies = useRef<(RapierRigidBody | null)[]>([]);
  const seen = useRef<number[]>([]);
  const rolled = useRef<number[]>([]);
  const parts = useRef<(InstancedMesh | null)[]>([]);
  const wheels = useRef<InstancedMesh>(null);
  const poles = useRef<InstancedMesh>(null);
  const lamps = useRef<InstancedMesh>(null);

  const shapes = useMemo(() => {
    const car = vehicleShapes(nodes, 'saloon');
    // The shared bodywork has its colour painted on. This copy takes a colour for each car instead.
    const paint = car.paint.clone();
    paint.deleteAttribute('color');
    const post = new BoxGeometry(0.12, 2.6, 0.12).translate(0, 1.3, 0);
    const head = new BoxGeometry(0.36, 1.05, 0.26).translate(0, 3.05, 0);
    const pole = mergeGeometries([post, head])!;
    post.dispose();
    head.dispose();
    return { car, paint, pole, lamp: new SphereGeometry(0.12, 10, 8), wheel: bake(nodes, 'wheel', [{ model: 'wheel' }]) };
  }, [nodes]);

  useEffect(() => {
    const meshes = [...parts.current, wheels.current, poles.current, lamps.current];
    for (const m of meshes) if (m) m.count = 0;
    for (let i = 0; i < MAX_TRAFFIC; i++) parts.current[0]!.setColorAt(i, PAINTS[i % PAINTS.length]!);
    for (let i = 0; i < MAX_POLES; i++) lamps.current!.setColorAt(i, LIGHT_COLOURS.red);
    return () => {
      for (const car of sim.cars) life.cars.delete(car.id);
      for (const m of meshes) m?.dispose();
      shapes.paint.dispose();
      shapes.pole.dispose();
      shapes.lamp.dispose();
    };
  }, [sim, shapes]);

  const showLights = () => {
    let n = 0;
    for (let node = 0; node < STREETS.length; node++) {
      if (!hasLights(node)) continue;
      const c = NODES[node]!;
      if (Math.hypot(c.x - viewer.x, c.z - viewer.z) > LIGHTS_NEAR) continue;
      for (const from of STREETS[node]!) {
        if (n >= MAX_POLES) break;
        const a = NODES[from]!;
        const l = Math.hypot(c.x - a.x, c.z - a.z);
        const fx = (c.x - a.x) / l;
        const fz = (c.z - a.z) / l;
        const x = c.x - fx * 6 - fz * 6;
        const z = c.z - fz * 6 + fx * 6;
        const y = heightAt(x, z);
        const light = lightAt(node, Math.abs(fx) > Math.abs(fz) ? 'x' : 'z', sim.time);
        at.position.set(x, y, z);
        at.rotation.set(0, Math.atan2(-fx, -fz), 0);
        at.updateMatrix();
        poles.current!.setMatrixAt(n, at.matrix);
        at.position.set(x - fx * 0.12, y + LIGHT_HEIGHTS[light], z - fz * 0.12);
        at.updateMatrix();
        lamps.current!.setMatrixAt(n, at.matrix);
        lamps.current!.setColorAt(n, LIGHT_COLOURS[light]);
        n++;
      }
    }
    poles.current!.count = n;
    lamps.current!.count = n;
    poles.current!.instanceMatrix.needsUpdate = true;
    lamps.current!.instanceMatrix.needsUpdate = true;
    lamps.current!.instanceColor!.needsUpdate = true;
  };

  // After the player's vehicle has moved.
  useFrame((_, delta) => {
    if (!isLive()) return;
    const began = performance.now();
    const dt = Math.min(delta, 0.1);
    viewer.x = readout.x;
    viewer.z = readout.z;
    viewer.yaw = readout.yaw;

    const { obstacles } = sim;
    obstacles.count = 0;
    if (!useGame.getState().driving) obstacles.add(readout.x, readout.y, readout.z, 0.5);
    for (const v of session.vehicles.values()) obstacles.add(v.drawn.x, v.drawn.y, v.drawn.z, 2);
    for (const c of life.cars.values()) if (c.kind === 'police') obstacles.add(c.x, c.y, c.z, 2);
    for (const p of life.people.values()) {
      if (Math.abs(p.x - viewer.x) < 200 && Math.abs(p.z - viewer.z) < 200) obstacles.add(p.x, p.y, p.z, 0.4);
    }
    sim.step(dt, viewer);

    let n = 0;
    for (const car of sim.cars) {
      const body = bodies.current[car.index];
      if (!car.active) {
        if (life.cars.delete(car.id)) body?.setTranslation({ x: car.index * 8, y: AWAY, z: 0 }, false);
        continue;
      }
      life.cars.set(car.id, car);
      at.position.set(car.x, car.y, car.z);
      at.rotation.set(car.pitch, car.yaw, 0);
      at.updateMatrix();
      if (body) {
        // A car that was just put down must not sweep across the city to get there.
        if (seen.current[car.index] !== car.placed) {
          seen.current[car.index] = car.placed;
          body.setTranslation(at.position, true);
          body.setRotation(at.quaternion, true);
        }
        body.setNextKinematicTranslation(at.position);
        body.setNextKinematicRotation(at.quaternion);
      }
      for (const m of parts.current) m!.setMatrixAt(n, at.matrix);
      parts.current[0]!.setColorAt(n, PAINTS[car.index % PAINTS.length]!);
      const roll = ((rolled.current[car.index] ?? 0) - (car.speed * dt) / CAR_WHEEL_RADIUS) % (Math.PI * 2);
      rolled.current[car.index] = roll;
      for (let i = 0; i < 4; i++) {
        const w = SPEC.wheels[i]!;
        wheel.position.set(w[0], CAR_WHEEL_RADIUS, w[2]);
        wheel.rotation.set(roll, 0, 0);
        wheel.updateMatrix();
        wheel.matrix.premultiply(at.matrix);
        wheels.current!.setMatrixAt(n * 4 + i, wheel.matrix);
      }
      n++;
    }
    for (const m of parts.current) {
      m!.count = n;
      m!.instanceMatrix.needsUpdate = true;
    }
    parts.current[0]!.instanceColor!.needsUpdate = true;
    wheels.current!.count = n * 4;
    wheels.current!.instanceMatrix.needsUpdate = true;
    if (lightTick.ready(dt)) showLights();
    life.aiMs += performance.now() - began;
  }, -0.4);

  const part = (i: number) => (m: InstancedMesh | null) => {
    parts.current[i] = m;
  };
  return (
    <>
      {sim.cars.map((car) => (
        <RigidBody
          key={car.id}
          ref={(b) => {
            bodies.current[car.index] = b;
          }}
          type="kinematicPosition"
          colliders={false}
          position={[car.index * 8, AWAY, 0]}
        >
          <CuboidCollider args={[...SPEC.chassis.half]} position={[0, SPEC.chassis.y, 0]} friction={0.2} />
        </RigidBody>
      ))}
      <instancedMesh ref={part(0)} args={[shapes.paint, undefined, MAX_TRAFFIC]} frustumCulled={false} dispose={null}>
        <meshStandardMaterial roughness={0.25} metalness={0.35} />
      </instancedMesh>
      <instancedMesh ref={part(1)} args={[shapes.car.glass, undefined, MAX_TRAFFIC]} frustumCulled={false} dispose={null}>
        <meshStandardMaterial vertexColors roughness={0.05} metalness={0.2} />
      </instancedMesh>
      <instancedMesh ref={part(2)} args={[shapes.car.rest, undefined, MAX_TRAFFIC]} frustumCulled={false} dispose={null}>
        <meshStandardMaterial vertexColors roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={part(3)} args={[shapes.car.head, undefined, MAX_TRAFFIC]} frustumCulled={false} dispose={null}>
        <meshStandardMaterial color="#fff3d6" emissive="#ffe6b8" emissiveIntensity={3} />
      </instancedMesh>
      <instancedMesh ref={part(4)} args={[shapes.car.tail, undefined, MAX_TRAFFIC]} frustumCulled={false} dispose={null}>
        <meshStandardMaterial color="#5a0a0a" emissive="#ff1a0a" emissiveIntensity={1.6} />
      </instancedMesh>
      <instancedMesh ref={wheels} args={[shapes.wheel, undefined, MAX_TRAFFIC * 4]} frustumCulled={false} dispose={null}>
        <meshStandardMaterial vertexColors roughness={0.55} />
      </instancedMesh>
      <instancedMesh ref={poles} args={[shapes.pole, undefined, MAX_POLES]} frustumCulled={false} dispose={null}>
        <meshStandardMaterial color="#1b1e20" roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={lamps} args={[shapes.lamp, undefined, MAX_POLES]} frustumCulled={false} dispose={null}>
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </>
  );
}
