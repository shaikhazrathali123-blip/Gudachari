'use client';

import { useFrame } from '@react-three/fiber';
import {
  CapsuleCollider,
  type RapierCollider,
  type RapierRigidBody,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
} from '@react-three/rapier';
import { useEffect, useRef } from 'react';
import { type Group, type PerspectiveCamera, Vector3 } from 'three';
import { CameraRig, damp } from '../core/cameraRig';
import type { InputManager } from '../core/input';
import { focus } from '../core/focus';
import { night } from '../core/night';
import { session } from '../core/session';
import { shot } from '../core/shot';
import { isLive, useGame, useSettings } from '../core/store';
import type { Level } from '../world/levels';
import type { PlayerModelHandle } from './PlayerModel';
import { RealPerson } from './RealPerson';
import { PLAYER, type PlayerInput, PlayerSim } from './playerSim';
import { readout } from '../core/readout';

const HEIGHT = PLAYER.standHalfHeight + PLAYER.radius;
/** Closer than this the camera would be inside the player, so the model is hidden. */
const HIDE_DISTANCE = 0.75;

const feet = new Vector3();

/** Seconds after looking around before the camera drifts back behind the car. */
const LOOK_PAUSE = 1.2;
const AWAY = -60;
const NOBODY: PlayerInput = { x: 0, z: 0, sprint: false, crouch: false };

export function Player({ input, level }: { input: InputManager; level: Level }) {
  const { world, rapier } = useRapier();
  const body = useRef<RapierRigidBody>(null);
  const collider = useRef<RapierCollider>(null);
  const anchor = useRef<Group>(null);
  const facing = useRef<Group>(null);
  const model = useRef<PlayerModelHandle>(null);
  const sim = useRef<PlayerSim>(null);
  const rig = useRef<CameraRig>(null);
  const sinceLook = useRef(0);
  const move = useRef<PlayerInput>({ x: 0, z: 0, sprint: false, crouch: false });

  useEffect(() => {
    const player = new PlayerSim(rapier, world, body.current!, collider.current!, level.spawn);
    sim.current = player;
    rig.current = new CameraRig(rapier, world, body.current!);
    const view = rig.current;
    session.player = {
      capture: () => ({
        ...(useGame.getState().driving && session.car ? session.car.body.translation() : player.position),
        yaw: view.yaw,
        pitch: view.pitch,
        facing: facing.current!.rotation.y,
        crouch: move.current.crouch,
      }),
      restore: (p) => {
        player.teleport(p.x, p.y, p.z);
        move.current.crouch = p.crouch;
        view.yaw = p.yaw;
        view.pitch = p.pitch;
        facing.current!.rotation.y = p.facing;
        // Physics may be paused, so move the picture and the camera straight away.
        anchor.current!.parent!.position.set(p.x, p.y, p.z);
        const car = useGame.getState().driving ? session.car : null;
        view.follow(car?.body ?? null, car?.kind, car?.speed);
        view.update(p, p.crouch, 10);
      },
      stand: (p, turn) => {
        player.teleport(p.x, p.y, p.z);
        facing.current!.rotation.y = turn;
        anchor.current!.parent!.position.set(p.x, p.y, p.z);
      },
    };
    return () => {
      session.player = null;
      player.dispose();
      sim.current = null;
      rig.current = null;
    };
  }, [rapier, world, level]);

  // Order each frame: read input (-2), advance physics (-1, set on <Physics>), then draw (0).
  useFrame((_, dt) => {
    const f = input.sample(dt);
    const { driving } = useGame.getState();
    focus.held = night.on || (f.focus && isLive() && !driving);
    if (!isLive() || !rig.current) return;
    const { sensitivity, invertY, walkSpeed } = useSettings.getState();
    rig.current.turn(f.lookX * sensitivity, f.lookY * sensitivity * (invertY ? -1 : 1));
    sinceLook.current = f.lookX || f.lookY ? 0 : sinceLook.current + dt;
    const sin = Math.sin(rig.current.yaw);
    const cos = Math.cos(rig.current.yaw);
    const m = move.current;
    m.x = f.moveX * cos - f.moveY * sin;
    m.z = -f.moveX * sin - f.moveY * cos;
    m.walkSpeed = walkSpeed;
    m.sprint = f.sprint && !f.focus;
    if (driving) m.crouch = false;
    else if (f.crouchPressed) m.crouch = !m.crouch;
  }, -2);

  useBeforePhysicsStep(() => {
    const s = sim.current;
    if (!s) return;
    const car = useGame.getState().driving ? session.car : null;
    if (!car) return s.step(move.current);
    // At the wheel, her body waits deep underground, out of the way of the car. Do not switch its collider off
    // instead: moving a collider that is off makes Rapier 0.19 lose the car's own collider.
    if (s.position.y > AWAY / 2) s.teleport(0, AWAY, 0);
    else if (s.crouching) s.step(NOBODY);
  });

  useFrame(({ camera }, dt) => {
    const s = sim.current;
    const r = rig.current;
    if (!s || !r) return;
    const playing = isLive();
    const { phase, driving } = useGame.getState();
    const car = driving ? session.car : null;

    // The anchor has the position smoothed between physics steps.
    if (car) feet.copy(car.drawn as Vector3);
    else anchor.current!.getWorldPosition(feet);
    r.follow(car?.body ?? null, car?.kind, car?.speed);
    if (playing && car) {
      if (sinceLook.current > LOOK_PAUSE && Math.abs(car.speed) > 1.5) {
        r.settleBehind(car.yaw, 1.2 + Math.abs(car.speed) * 0.12, dt);
      }
      r.update(feet, false, dt);
    } else if (playing) {
      r.update(feet, s.crouching, dt);
      const m = move.current;
      if (m.x !== 0 || m.z !== 0) {
        const turn = Math.atan2(-m.x, -m.z) - facing.current!.rotation.y;
        const shortest = Math.atan2(Math.sin(turn), Math.cos(turn));
        facing.current!.rotation.y += shortest - damp(shortest, 0, 14, dt);
      }
      model.current!.animate(s.speed, s.crouching, dt);
    } else if (phase === 'ready') {
      r.update(feet, false, dt);
      model.current!.animate(0, false, dt);
    }
    facing.current!.visible = !car && !shot.current && r.distance > HIDE_DISTANCE;
    if (phase === 'ready' && level.title) {
      const { from, to } = level.title;
      camera.position.set(from[0], from[1], from[2]);
      camera.lookAt(to[0], to[1], to[2]);
    } else if (shot.current) {
      shot.current(camera as PerspectiveCamera, dt);
    } else {
      camera.position.set(r.position.x, r.position.y, r.position.z);
      camera.rotation.set(-r.pitch, r.yaw, 0, 'YXZ');
    }

    readout.x = feet.x;
    readout.y = feet.y;
    readout.z = feet.z;
    readout.speed = car ? car.speed : s.speed;
    readout.yaw = r.yaw;
    readout.damage = car ? car.damage : 0;
    readout.grounded = car ? true : s.grounded;
    readout.crouching = s.crouching;
  });

  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false} position={level.spawn as [number, number, number]}>
      <CapsuleCollider ref={collider} args={[PLAYER.standHalfHeight, PLAYER.radius]} position={[0, HEIGHT, 0]} />
      <group ref={anchor}>
        <group ref={facing}>
          <RealPerson ref={model} who="rhea" />
        </group>
      </group>
    </RigidBody>
  );
}
