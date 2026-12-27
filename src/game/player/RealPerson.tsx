'use client';

import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { forwardRef, type ReactNode, useEffect, useImperativeHandle, useMemo } from 'react';
import { type Bone, type Camera, Euler, type Mesh, MeshBasicMaterial, type MeshStandardMaterial, type Object3D, Quaternion, type SkinnedMesh, Sphere, Vector3 } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { PersonModel } from '@/content/schema';
import { damp } from '../core/cameraRig';
import { readout } from '../core/readout';
import type { PlayerModelHandle } from './PlayerModel';
import { PLAYER } from './playerSim';
import { type Legs, type Mix, blink, finish, glance, headTurn, lean, pace, pose, strideAt } from './gait';
import { type Versions, dressUp, joinVersions } from './personLook';

/** People made by blender/people. Every one has the same skeleton, so all of them can move this way. */
const fileOf = (who: PersonModel) => `/assets/models/people/${who}.glb`;
/** Starts loading someone before they are needed. */
export const preloadPerson = (who: PersonModel) => useGLTF.preload(fileOf(who), false, false);
preloadPerson('rhea');

const WALK = PLAYER.walkSpeed;
const RUN = PLAYER.sprintSpeed;
/** Metres from the camera where the light version takes over. The gap between the two stops it from changing back and forth. */
const LIGHT_BEYOND = 9.4;
const FULL_WITHIN = 8.6;
/** Eyelids, eyes and fingers move only this close. */
const FACE_SEEN = 7;
/** Radians that a lid turns to close, and that eyes look to the side by themselves. */
const LID = 0.98;
const WANDER = 0.16;
const EYES = ['eye_l', 'eye_r'];
const LIDS = ['lid_l', 'lid_r'];
const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const;
const FINGER_BONES = (['l', 'r'] as const).flatMap((side) => FINGERS.flatMap((f, i) => [1, 2].map((n) => ({ name: `${f}_0${n}_${side}`, way: side === 'l' ? -1 : 1, late: i * 0.5 }))));
const euler = new Euler();
const turn = new Quaternion();
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

interface Joint {
  bone: Bone;
  /** The bone's direction at rest, seen from its parent and from the whole person. */
  before: Quaternion;
  after: Quaternion;
}

/** Thin parts need their see-through edges handled so that rain and fog never show in front of them. */
function prepare(mesh: Mesh, eye: Vector3): void {
  const material = mesh.material as MeshStandardMaterial;
  const part = material.name.split('_').slice(1).join('_');
  // Large enough for any pose, so nobody behind the camera is drawn.
  (mesh as SkinnedMesh).boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 1.5);
  for (const picture of [material.map, material.normalMap]) if (picture) picture.anisotropy = 8;
  dressUp(material, eye);
  mesh.castShadow = part !== 'lashes' && part !== 'eyes';
  mesh.receiveShadow = part !== 'lashes';
  if (part === 'hair' || part === 'eyes') {
    material.transparent = false;
    material.depthWrite = true;
    material.alphaTest = part === 'hair' ? 0.4 : 0.5;
  } else if (part === 'lashes') {
    material.transparent = true;
    material.depthWrite = false;
  }
}

const joined = new WeakSet<Object3D>();

/** Every file holds a full and a light version of each part. They become one shape, once for each file. */
function join(scene: Object3D): void {
  if (joined.has(scene)) return;
  joined.add(scene);
  const full = new Map<string, Mesh>();
  const light: Mesh[] = [];
  scene.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    if (mesh.name.includes('_light')) light.push(mesh);
    else full.set((mesh.material as MeshStandardMaterial).name, mesh);
  });
  for (const mesh of light) {
    const other = full.get((mesh.material as MeshStandardMaterial).name)!;
    other.geometry = joinVersions(other.geometry, mesh.geometry);
    mesh.removeFromParent();
  }
}

/** What each person needs to know when they are drawn. */
interface View {
  far: boolean;
  camera: Camera | null;
}

/** Chooses which triangles to draw. Shadows and mirrors always use the light version, whatever the picture shows. */
function chooseVersion(mesh: Mesh, view: View): void {
  const versions = mesh.geometry.userData.versions as Versions | undefined;
  if (!versions) return;
  const { full, light } = versions;
  mesh.onBeforeShadow = () => mesh.geometry.setDrawRange(full, light);
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    if (view.far || camera !== view.camera) mesh.geometry.setDrawRange(full, light);
    else mesh.geometry.setDrawRange(0, full);
  };
}

function build(scene: Object3D) {
  join(scene);
  const root = clone(scene);
  const view: View = { far: false, camera: null };
  root.updateMatrixWorld(true);
  const joints = new Map<string, Joint>();
  const shadows: Mesh[] = [];
  const small: Mesh[] = [];
  const place = (name: string) => root.getObjectByName(name)!.getWorldPosition(new Vector3());
  const eye = root.getObjectByName('eye_l') ? place('eye_l') : new Vector3();
  eye.x = Math.abs(eye.x);
  root.traverse((o) => {
    if ((o as Mesh).isMesh) {
      prepare(o as Mesh, eye);
      chooseVersion(o as Mesh, view);
      (o.castShadow ? shadows : small).push(o as Mesh);
    }
    if (!(o as Bone).isBone) return;
    const world = o.getWorldQuaternion(new Quaternion());
    const parent = o.parent!.getWorldQuaternion(new Quaternion());
    joints.set(o.name, { bone: o as Bone, before: parent.invert(), after: world });
  });
  const [hip, knee, ankle, ball] = ['thigh_l', 'calf_l', 'foot_l', 'ball_l'].map(place) as [Vector3, Vector3, Vector3, Vector3];
  const legs: Legs = {
    thigh: hip.distanceTo(knee),
    shin: knee.distanceTo(ankle),
    ankle: ankle.y,
    heel: 0.055,
    ball: Math.abs(ball.z - ankle.z),
    ballHeight: ball.y,
    toes: 0.06,
    side: Math.abs(hip.x),
  };
  const pelvis = joints.get('pelvis')!.bone;
  const before = joints.get('pelvis')!.before;
  return {
    root,
    view,
    shadows,
    small,
    legs,
    pelvis,
    /** Where the pelvis bone sits, and how to move it straight up in its parent's directions. */
    rest: pelvis.position.clone(),
    up: new Vector3(0, 1, 0).applyQuaternion(before),
    side: new Vector3(1, 0, 0).applyQuaternion(before),
    hipHeight: hip.y,
    eyes: eye.y,
    /** How far a joint has turned from rest, seen from the whole person. */
    turnOf(name: string) {
      const j = joints.get(name)!;
      return j.bone.getWorldQuaternion(new Quaternion()).multiply(j.after.clone().invert());
    },
    /** Turns a joint around the person's own axes, whatever way the bone itself points. */
    set(name: string, x: number, y = 0, z = 0) {
      const j = joints.get(name);
      if (!j) return;
      j.bone.quaternion.copy(j.before).multiply(turn.setFromEuler(euler.set(x, y, z))).multiply(j.after);
    },
  };
}

/** Chooses the full or the light version for this camera, and returns how far away it is. */
function lookAt({ view, root }: ReturnType<typeof build>, camera: Camera): number {
  const [e, c] = [root.matrixWorld.elements, camera.matrixWorld.elements];
  const distance = Math.hypot(e[12]! - c[12]!, e[13]! + 1 - c[13]!, e[14]! - c[14]!);
  view.camera = camera;
  view.far = distance > (view.far ? FULL_WITHIN : LIGHT_BEYOND);
  return distance;
}

export interface StillPose {
  /** Height of the hips above the ground. */
  hips: number;
  /** Turns of each joint, in radians, around the person's own axes. */
  joints: Record<string, readonly [number, number?, number?]>;
  eyesShut?: boolean;
}

/** Someone who never moves. `children` are fixed between the eyes, facing the way the face does (north is ahead). */
export function StillPerson({ who, pose: still, children }: { who: PersonModel; pose: StillPose; children?: ReactNode }) {
  const { scene } = useGLTF(fileOf(who), false, false);
  const person = useMemo(() => {
    const p = build(scene);
    p.pelvis.position.copy(p.rest).addScaledVector(p.up, still.hips - p.hipHeight);
    for (const [name, [x, y = 0, z = 0]] of Object.entries(still.joints)) p.set(name, x, y, z);
    if (still.eyesShut) for (const lid of LIDS) p.set(lid, -LID);
    p.root.updateMatrixWorld(true);
    const place = (name: string) => p.root.getObjectByName(name)!.getWorldPosition(new Vector3());
    return { ...p, face: place('eye_l').add(place('eye_r')).multiplyScalar(0.5), turned: p.turnOf('head') };
  }, [scene, still]);
  useFrame(({ camera }) => void lookAt(person, camera));
  return (
    <>
      <primitive object={person.root} />
      <group position={person.face} quaternion={person.turned}>
        {children}
      </group>
    </>
  );
}

/** A detailed person with a skeleton. Takes the place of PlayerModel. */
export const RealPerson = forwardRef<PlayerModelHandle, { who: PersonModel }>(function RealPerson({ who }, ref) {
  const { scene } = useGLTF(fileOf(who), false, false);
  const person = useMemo(() => build(scene), [scene]);
  // Each person starts at a different moment, so a group does not breathe as one.
  const state = useMemo(() => ({ phase: 0, face: true, time: [...who].reduce((n, c) => n + c.charCodeAt(0) * 1.7, 0) % 60, look: 0, bank: 0, mix: { move: 0, run: 0, crouch: 0, stride: 1 } as Mix }), [who]);

  useFrame(({ camera }) => {
    state.face = lookAt(person, camera) < FACE_SEEN;
  });

  useImperativeHandle(ref, () => ({
    eyes: person.eyes,
    simplify(far) {
      for (const m of person.shadows) m.castShadow = !far;
      for (const m of person.small) m.visible = !far;
    },
    animate(speed, crouching, dt, turning) {
      const { mix: m, ...s } = state;
      const { legs, set } = person;
      m.move = damp(m.move, clamp01(speed / 0.6), speed > 0.05 ? 12 : 8, dt);
      m.run = damp(m.run, clamp01((speed - WALK) / (RUN - WALK)), 7, dt);
      m.crouch = damp(m.crouch, crouching ? 1 : 0, 11, dt);
      // The last step keeps its length while she comes to rest.
      if (speed > 0.05) m.stride = damp(m.stride, strideAt(speed, m.crouch > 0.5 ? PLAYER.crouchSpeed : WALK), 10, dt);
      const phase = s.phase + (speed > 0.05 ? pace(speed, m) * dt : finish(s.phase, m, dt));
      // A heel lands at 0 and at half way round.
      if (who === 'rhea' && Math.floor(phase / Math.PI) !== Math.floor(s.phase / Math.PI)) readout.steps++;
      state.phase = phase % (Math.PI * 2);
      state.time = s.time + dt;
      const p = pose(state.phase, m, legs);
      const still = 1 - m.move;
      const calm = still * (1 - m.crouch);
      const breath = Math.sin(state.time * 1.5) * (0.014 + 0.012 * m.run);
      // Standing people rest on one leg. The hips move over it while both feet stay where they are.
      const rest = calm * lean(state.time);
      const over = rest * 0.022 + p.shift;
      const splay = -over / (legs.thigh + legs.shin);
      const tilt = rest * 0.022;

      // Others look at Riya when she is near and not behind them.
      if (who !== 'rhea') {
        const e = person.root.matrixWorld.elements;
        const dx = readout.x - e[12]!;
        const dz = readout.z - e[14]!;
        const angle = Math.atan2(-(dx * e[0]! + dz * e[2]!), -(dx * e[8]! + dz * e[10]!));
        state.look = damp(state.look, headTurn(angle, Math.hypot(dx, dz)), 3.2, dt);
      }
      if (turning) {
        // The eyes go to the new direction first, and the body leans into the curve.
        state.look = damp(state.look, Math.min(0.6, Math.max(-0.6, turning.ahead * 0.6)), 9, dt);
        state.bank = damp(state.bank, Math.min(0.09, Math.max(-0.09, turning.rate * speed * 0.011)), 8, dt);
        person.root.rotation.z = state.bank;
      }
      const look = state.look;

      person.pelvis.position.copy(person.rest).addScaledVector(person.up, p.hips - person.hipHeight).addScaledVector(person.side, over);
      set('pelvis', p.lean * 0.25, p.twist, p.sway + tilt);
      // The legs hang from the pelvis, so its own tilt is taken out again.
      for (let i = 0; i < 2; i++) {
        const l = i ? p.right : p.left;
        const side = i ? 'r' : 'l';
        // The knee of the leg without weight gives a little.
        const ease = Math.max(0, i ? -rest : rest) * 0.1;
        const inwards = (i ? -1 : 1) * p.narrow;
        set(`thigh_${side}`, l.hip - p.lean * 0.25 + ease, -p.twist, -p.sway - tilt + splay + inwards);
        set(`calf_${side}`, l.knee - ease * 2);
        set(`foot_${side}`, l.ankle + ease, 0, -splay - inwards);
        set(`ball_${side}`, l.toes);
      }
      set('spine_01', p.lean * 0.25, -p.twist * 0.6, -p.sway * 0.8 - tilt * 1.3);
      set('spine_02', p.lean * 0.25 + breath * 0.5, -p.twist * 0.6 + look * 0.06);
      set('spine_03', p.lean * 0.25 + breath * 0.5, -p.twist * 0.6 + look * 0.08);
      set('clavicle_l', 0, 0, -breath * 0.7);
      set('clavicle_r', 0, 0, breath * 0.7);
      set('neck_01', -p.lean * 0.35 - breath * 0.5, p.twist * 0.4 + look * 0.36, tilt * 0.6);
      set('head', -p.lean * 0.4 - breath * 0.5, p.twist * 0.4 + look * 0.5 + still * Math.sin(state.time * 0.31) * 0.05);
      // Far away the eyes stay open and still, so nobody is left in the middle of a blink.
      const lids = state.face ? blink(state.time) : 0;
      const ex = state.face ? glance(state.time, 5) * WANDER * 0.5 : 0;
      const ey = state.face ? glance(state.time, 2) * WANDER : 0;
      for (const eye of EYES) set(eye, ex, ey);
      for (const lid of LIDS) set(lid, -lids * LID + Math.min(0, ex) * 0.6);
      // Hands are never quite still.
      if (state.face) for (const f of FINGER_BONES) set(f.name, 0, 0, f.way * calm * 0.05 * Math.sin(state.time * 0.5 + f.late));
      const out = 0.03 + m.run * 0.08;
      set('upperarm_l', p.armLeft - m.run * 0.25, 0, -out);
      set('upperarm_r', p.armRight - m.run * 0.25, 0, out);
      set('lowerarm_l', p.elbowLeft, 0, 0);
      set('lowerarm_r', p.elbowRight, 0, 0);
    },
  }));

  return <primitive object={person.root} />;
});

export type Pose = Pick<StillPose, 'joints'> & { /** Height of the hips above the feet. Standing, when left out. */ hips?: number };

export interface GhostHandle {
  /** `t` goes from the first pose to the second. */
  pose: (from: Pose, to?: Pose, t?: number) => void;
  /** Turns one joint further, after `pose`. */
  set: (joint: string, x: number, y?: number, z?: number) => void;
  /** 0 cannot be seen. */
  fade: (amount: number) => void;
  /** How dark the hands are, from 0 to 1. */
  hands: (amount: number) => void;
}

const HAND_SIZE = 0.17;

/** A figure made of pale light, or of shadow. It has no face: only a shape that somebody imagines. */
export const GhostPerson = forwardRef<GhostHandle, { who: PersonModel; shadow?: boolean }>(function GhostPerson({ who, shadow = false }, ref) {
  const { scene } = useGLTF(fileOf(who), false, false);
  const { person, look, materials, block } = useMemo(() => {
    const person = build(scene);
    const hand = person.root.getObjectByName('hand_l')!.getWorldPosition(new Vector3());
    const look = { uFade: { value: 0 }, uHands: { value: 0 }, uHand: { value: hand.setX(Math.abs(hand.x)) } };
    // His coat hangs where his hands do, so only the skin is allowed to turn dark.
    const make = (skin: boolean) => {
      const material = new MeshBasicMaterial({ color: '#a9c4d6', transparent: true, depthWrite: false, fog: false });
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, look, skin ? {} : { uHands: { value: 0 } });
        shader.vertexShader = shader.vertexShader
          .replace('void main() {', 'uniform vec3 uHand;\nvarying float vHand;\nvarying vec3 vFacing;\nvarying vec3 vSeen;\nvoid main() {')
          .replace('#include <begin_vertex>', `#include <begin_vertex>\nvHand = 1.0 - smoothstep(${(HAND_SIZE * 0.6).toFixed(3)}, ${HAND_SIZE.toFixed(3)}, distance(vec3(abs(position.x), position.yz), uHand));`)
          .replace(
            '#include <project_vertex>',
            `#include <project_vertex>
            vec3 ghostNormal = normal;
            #ifdef USE_SKINNING
              mat4 ghostSkin = bindMatrixInverse * (skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW) * bindMatrix;
              ghostNormal = (ghostSkin * vec4(normal, 0.0)).xyz;
            #endif
            vFacing = normalize(normalMatrix * ghostNormal);
            vSeen = normalize(-mvPosition.xyz);`,
          );
        shader.fragmentShader = shader.fragmentShader
          .replace('void main() {', 'uniform float uFade;\nuniform float uHands;\nvarying float vHand;\nvarying vec3 vFacing;\nvarying vec3 vSeen;\nvoid main() {')
          .replace(
            '#include <opaque_fragment>',
            `float edge = 1.0 - abs(dot(normalize(vFacing), normalize(vSeen)));
            ${shadow ? 'outgoingLight *= 0.02 + 0.5 * edge * edge * edge * edge;\ndiffuseColor.a = uFade * 0.95;' : 'outgoingLight *= 0.35 + 0.95 * edge * edge;\ndiffuseColor.a = uFade * (0.5 + 0.45 * edge);\noutgoingLight = mix(outgoingLight, vec3(0.012, 0.01, 0.012), vHand * uHands);\ndiffuseColor.a = mix(diffuseColor.a, uFade, vHand * uHands);'}
            #include <opaque_fragment>`,
          );
      };
      material.customProgramCacheKey = () => `ghost-${shadow}`;
      return material;
    };
    const materials = { skin: make(true), rest: make(false) };
    // Drawn first, only into the depth, so that the far side of the body does not show through the near side.
    const block = new MeshBasicMaterial({ colorWrite: false, transparent: true });
    for (const mesh of [...person.shadows, ...person.small]) {
      const part = (mesh.material as MeshStandardMaterial).name.split('_')[1];
      mesh.castShadow = mesh.receiveShadow = false;
      if (part === 'eyes' || part === 'lashes' || part === 'hair') {
        mesh.visible = false;
        continue;
      }
      mesh.material = part === 'skin' ? materials.skin : materials.rest;
      mesh.renderOrder = 21;
      mesh.frustumCulled = false;
      const first = mesh.clone(false);
      first.material = block;
      first.renderOrder = 20;
      first.onBeforeRender = mesh.onBeforeRender;
      mesh.parent!.add(first);
    }
    return { person, look, materials, block };
  }, [scene, shadow]);
  useEffect(
    () => () => {
      materials.skin.dispose();
      materials.rest.dispose();
      block.dispose();
    },
    [materials, block],
  );
  useFrame(({ camera }) => void lookAt(person, camera));

  useImperativeHandle(ref, () => ({
    pose(from, to = from, t = 0) {
      const hips = (from.hips ?? person.hipHeight) * (1 - t) + (to.hips ?? person.hipHeight) * t;
      person.pelvis.position.copy(person.rest).addScaledVector(person.up, hips - person.hipHeight);
      for (const name of new Set([...Object.keys(from.joints), ...Object.keys(to.joints)])) {
        const [ax, ay = 0, az = 0] = from.joints[name] ?? [0];
        const [bx, by = 0, bz = 0] = to.joints[name] ?? [0];
        person.set(name, ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t);
      }
    },
    set: person.set,
    fade(amount) {
      look.uFade.value = amount;
      person.root.visible = amount > 0.01;
    },
    hands(amount) {
      look.uHands.value = amount;
    },
  }));

  return <primitive object={person.root} />;
});
