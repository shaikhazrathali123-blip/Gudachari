'use client';

import { useFrame } from '@react-three/fiber';
import { CuboidCollider, type RapierRigidBody, RigidBody, useBeforePhysicsStep, useRapier } from '@react-three/rapier';
import { useEffect, useMemo, useRef } from 'react';
import {
  type BufferGeometry, Color, type Group, type InstancedMesh, type Material, type Mesh, type MeshStandardMaterial, Object3D, Sphere, type SpotLight, Vector3,
} from 'three';
import { focus } from '../core/focus';
import type { InputManager } from '../core/input';
import { type CarLink, session } from '../core/session';
import { isLive, useGame } from '../core/store';
import { useModels } from '../world/models';
import { Glows } from '../world/Glows';
import { LEVELS } from '../world/levels';
import { weather } from '../world/weather';
import { PLAYER } from '../player/playerSim';
import { CarSim, PARKED, findExit } from './carSim';
import { merge, take } from './carModel';
import { PAINT_ROUGHNESS, carGlass, carPaint, carParts, carRain } from './materials';
import { GLASS, GLASS_ORDER, LOOKS, type VehicleShapes, dent, detailedShapes, holdShapes, lightWheel, vehicleShapes } from './shapes';
import { CAR_WHEEL_RADIUS, SPECS, type VehicleSpawn } from './specs';

/** Damage above which the right headlight is broken. */
const LAMP_BREAKS = 0.45;
/** The look changes in this many steps, so the bodywork is only reshaped when something was hit. */
const DENT_STEPS = 12;
const CLEAN = new Color('#ffffff');
const WRECKED = new Color('#5c534b');
/** Further from the camera than this, in metres, a vehicle is drawn with few triangles. */
const FAR = 38;
const PARTS = ['paint', 'glass', 'rest', 'head', 'tail'] as const satisfies readonly (keyof VehicleShapes)[];

/** Where each vehicle is drawn, for the lamp they share. */
const drawnAs = new Map<CarLink, Group>();
/** The vehicle that brings the lamp with it, one for each level. */
const LAMP_BEARERS = new Set(Object.values(LEVELS).map((l) => l.vehicles[0]));
const wheelAt = new Object3D();
wheelAt.rotation.order = 'YXZ';

/** True for the vehicle Riya is at the wheel of. */
const isDriven = (link: CarLink) => session.car === link && useGame.getState().driving;
/** The last vehicle driven keeps its lights on when she gets out. */
const isLit = (link: CarLink) => session.car === link;

/**
 * The one real light all vehicles share. It moves to the last vehicle driven. It is never added or removed
 * during play, because a change in the number of lights makes every shader compile again.
 */
function HeadLamp() {
  const holder = useRef<Group>(null);
  const lamp = useRef<SpotLight>(null);
  const aim = useMemo(() => new Object3D(), []);
  useEffect(() => {
    lamp.current!.target = aim;
  }, [aim]);
  // Just after the vehicles have moved.
  useFrame(() => {
    const car = session.car;
    const drawn = car ? drawnAs.get(car) : undefined;
    if (!car || !drawn) {
      lamp.current!.intensity = 0;
      return;
    }
    drawn.getWorldPosition(holder.current!.position);
    drawn.getWorldQuaternion(holder.current!.quaternion);
    const broken = car.damage > LAMP_BREAKS;
    lamp.current!.position.set(broken ? -LOOKS[car.kind].rightLamp[0] : 0, 0.75, LOOKS[car.kind].rightLamp[2] - 0.18);
    lamp.current!.intensity = (broken ? 75 : 130) * (1 - 0.7 * focus.amount);
  }, -0.45);
  return (
    <group ref={holder}>
      <spotLight ref={lamp} intensity={0} position={[0, 0.75, -2.35]} color="#ffe8c4" angle={0.62} penumbra={0.7} distance={48} decay={1.6} />
      <primitive object={aim} position={[0, -0.3, -14]} />
    </group>
  );
}

export function Car({ input, place }: { input: InputManager; place: VehicleSpawn }) {
  const { world, rapier } = useRapier();
  const nodes = useModels();
  const body = useRef<RapierRigidBody>(null);
  const model = useRef<Group>(null);
  const bodywork = useRef<Group>(null);
  const lights = useRef<Group>(null);
  const rightLight = useRef<Group>(null);
  const brokenLamp = useRef<Mesh>(null);
  const wheels = useRef<InstancedMesh>(null);
  /** One mesh for each of PARTS. */
  const pieces = useRef<(Mesh | null)[]>([]);
  /** This vehicle's own dented parts. Until something is hit, it draws the shared shapes. */
  const dented = useRef<BufferGeometry[]>(null);
  const shown = useRef(0);
  const far = useRef(false);
  const sim = useRef<CarSim>(null);
  const self = useRef<CarLink>(null);
  const head = useRef<MeshStandardMaterial>(null);
  const tail = useRef<MeshStandardMaterial>(null);

  const { kind } = place;
  const spec = SPECS[kind];
  const look = LOOKS[kind];
  const shapes = useMemo(() => detailedShapes(nodes, kind), [nodes, kind]);
  const simple = useMemo(() => vehicleShapes(nodes, kind), [nodes, kind]);
  const wheel = useMemo(() => merge(take('wheel', () => true)), []);
  const simpleWheel = useMemo(lightWheel, []);
  /** Covers the right headlight when it breaks. The other vehicles use a plain box. */
  const cover = useMemo(() => (kind === 'saloon' ? merge(take('lampCover', () => true)) : null), [kind]);
  const looks = useMemo(() => ({ paint: carPaint({ vertexColors: true }), glass: carGlass(), rest: carParts(), wheel: carParts({ wheel: true }) }), []);
  useEffect(
    () => () => {
      for (const g of [wheel, simpleWheel, cover]) g?.dispose();
      for (const m of Object.values(looks)) m.dispose();
    },
    [wheel, simpleWheel, cover, looks],
  );

  useEffect(() => {
    const letGo = holdShapes(kind);
    const drawn = model.current!;
    const turning = wheels.current!;
    turning.boundingSphere = new Sphere(new Vector3(0, 0.4, 0), 2.6);
    return () => {
      letGo();
      turning.dispose();
      drawn.traverse((o) => ((o as Mesh).material as Material | undefined)?.dispose());
      dented.current?.forEach((g) => g.dispose());
      dented.current = null;
      shown.current = 0;
      far.current = false;
    };
  }, [kind]);

  useEffect(() => {
    const car = new CarSim(world, body.current!, spec);
    sim.current = car;
    const drawn = new Vector3();
    const link: CarLink = {
      id: place.id,
      kind: place.kind,
      get damage() {
        return car.damage;
      },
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
        return { at: [p.x, p.y, p.z, q.x, q.y, q.z, q.w], damage: car.damage };
      },
      exit: () => findExit(world, new rapier.Capsule(PLAYER.standHalfHeight, PLAYER.radius), body.current!, car.yaw, spec.chassis.half),
      restore({ at, damage }) {
        const [x, y, z, qx, qy, qz, qw] = at as [number, number, number, number, number, number, number];
        car.place(x, y, z, { x: qx, y: qy, z: qz, w: qw });
        car.damage = damage;
        // Physics may be paused, so move the picture too.
        const holder = model.current!.parent!;
        holder.position.set(x, y, z);
        holder.quaternion.set(qx, qy, qz, qw);
        drawn.set(x, y, z);
      },
    };
    self.current = link;
    session.vehicles.set(link.id, link);
    drawnAs.set(link, model.current!);
    return () => {
      session.vehicles.delete(link.id);
      drawnAs.delete(link);
      if (session.car === link) {
        session.car = null;
        useGame.getState().set({ driving: false });
      }
      self.current = null;
      car.dispose();
      sim.current = null;
    };
  }, [world, rapier, place, spec]);

  useBeforePhysicsStep(() => {
    const car = sim.current;
    if (!car || !self.current) return;
    car.rain = weather.rain;
    car.step(isLive() && isDriven(self.current) ? input.car : PARKED);
  });

  /** Chooses between the dented, the detailed and the simple shapes. */
  const showShapes = () => {
    PARTS.forEach((name, i) => {
      pieces.current[i]!.geometry = shown.current > 0 ? dented.current![i]! : (far.current ? simple : shapes)[name];
    });
    wheels.current!.geometry = far.current ? simpleWheel : wheel;
  };

  /** Dents, dirt, clouded glass and a sagging body. Runs only when the damage has changed enough to see. */
  const showDamage = (step: number) => {
    shown.current = step;
    const d = step / DENT_STEPS;
    if (step > 0) {
      dented.current ??= PARTS.map((name) => shapes[name].clone());
      PARTS.forEach((name, i) => dent(shapes[name], dented.current![i]!, d, spec.chassis.half[2]));
    }
    showShapes();
    looks.paint.color.lerpColors(CLEAN, WRECKED, d);
    looks.paint.roughness = PAINT_ROUGHNESS + 0.5 * d;
    looks.glass.roughness = GLASS.roughness + 0.6 * d;
    looks.glass.opacity = GLASS.opacity + 0.35 * d;
    bodywork.current!.rotation.set(0.012 * d, 0, -0.03 * d);
    bodywork.current!.position.y = -0.03 * d;
  };

  // After physics (-1) and before the camera (0).
  useFrame(({ camera }) => {
    const car = sim.current;
    const link = self.current;
    if (!car || !link) return;
    model.current!.getWorldPosition(link.drawn as Vector3);
    const c = car.controller;
    const size = spec.wheelRadius / CAR_WHEEL_RADIUS;
    for (let i = 0; i < 4; i++) {
      const [x, y, z] = spec.wheels[i]!;
      wheelAt.position.set(x, y - Math.min(0.42, c.wheelSuspensionLength(i) ?? spec.spring), z);
      // The wheel has one good side. On the left it is turned round, so it also rolls the other way.
      const left = x < 0;
      const roll = c.wheelRotation(i) ?? 0;
      wheelAt.rotation.set(left ? -roll : roll, (i < 2 ? car.steering : 0) + (left ? Math.PI : 0), 0);
      wheelAt.scale.setScalar(size);
      wheelAt.updateMatrix();
      wheels.current!.setMatrixAt(i, wheelAt.matrix);
    }
    wheels.current!.instanceMatrix.needsUpdate = true;

    const step = Math.ceil(car.damage * DENT_STEPS);
    if (step !== shown.current) showDamage(step);
    const away = camera.position.distanceTo(link.drawn as Vector3) > FAR;
    if (away !== far.current) {
      far.current = away;
      showShapes();
    }
    carRain.value = weather.rain;
    const lit = isLit(link);
    const broken = car.damage > LAMP_BREAKS;
    lights.current!.visible = lit;
    rightLight.current!.visible = lit && !broken;
    brokenLamp.current!.visible = broken;
    head.current!.emissiveIntensity = lit ? 3 : 0.1;
    tail.current!.emissiveIntensity = !lit ? 0.15 : car.braking ? 5 : 1.2;
  }, -0.5);

  const piece = (i: number) => (m: Mesh | null) => {
    pieces.current[i] = m;
  };
  const start = place.position as [number, number, number];
  return (
    <>
      <RigidBody ref={body} type="dynamic" colliders={false} position={start} rotation={[0, place.yaw, 0]} canSleep={false}>
        <CuboidCollider args={[...spec.chassis.half]} position={[0, spec.chassis.y, 0]} density={0} friction={0.2} />
        <group ref={model}>
          <group ref={bodywork}>
            <mesh ref={piece(0)} geometry={shapes.paint} material={looks.paint} castShadow dispose={null} />
            <mesh ref={piece(1)} geometry={shapes.glass} material={looks.glass} renderOrder={GLASS_ORDER} dispose={null} />
            <mesh ref={piece(2)} geometry={shapes.rest} material={looks.rest} dispose={null} />
            <mesh ref={piece(3)} geometry={shapes.head} dispose={null}>
              <meshStandardMaterial ref={head} color="#fff3d6" emissive="#ffe6b8" emissiveIntensity={3} />
            </mesh>
            <mesh ref={piece(4)} geometry={shapes.tail} dispose={null}>
              <meshStandardMaterial ref={tail} color="#5a0a0a" emissive="#ff1a0a" emissiveIntensity={1.2} />
            </mesh>
            <mesh ref={brokenLamp} position={cover ? [0, 0, 0] : look.rightLamp} visible={false}>
              {cover ? <primitive object={cover} attach="geometry" /> : <boxGeometry args={[0.44, 0.23, 0.2]} />}
              <meshStandardMaterial color="#0c0d0e" roughness={0.9} />
            </mesh>
            <group ref={lights}>
              <Glows points={look.glows} />
            </group>
            <group ref={rightLight}>
              <Glows points={look.rightGlow} />
            </group>
          </group>
          <instancedMesh ref={wheels} args={[wheel, looks.wheel, 4]} dispose={null} />
        </group>
      </RigidBody>
      {LAMP_BEARERS.has(place) && <HeadLamp />}
    </>
  );
}
