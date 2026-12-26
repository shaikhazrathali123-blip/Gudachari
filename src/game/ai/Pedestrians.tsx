'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { type BufferGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import { readout } from '../core/readout';
import { session } from '../core/session';
import { isLive, useGame } from '../core/store';
import { type Nodes, type Piece, bake, useModels } from '../world/models';
import { type LifeCar, MAX_PEDESTRIANS, life } from './life';
import { FIRST_CAP, HAIRSTYLES, KNEE, hipHeight, isFar, kneeAngle, thighAngle } from './pedestrianLook';
import { roundedPost, simplify, umbrella } from './pedestrianShapes';
import { type Danger, type Pedestrian, PedestrianSim } from './pedestrianSim';

const SHOULDER = 0.415;
const colours = (...list: string[]) => list.map((c) => new Color(c));
const COATS = colours('#4b5a68', '#7a3b34', '#3f5a48', '#8a7a58', '#2f3440', '#8b8f94', '#5b4468', '#a0623a', '#35607a', '#b3a58c');
const TROUSERS = colours('#22252a', '#2d3a4e', '#4a4238', '#3a3d42', '#5a5348');
const SKINS = colours('#e0b796', '#c99a78', '#a87550', '#7a5036', '#553625');
const HAIRS = colours('#17110e', '#3a2618', '#6b4a2c', '#8f8a84', '#a8854e');
/** Hats, caps and umbrellas. */
const CLOTHS = colours('#1d2026', '#6e2b2b', '#2c4a5e', '#8c7f63', '#3d4a35', '#a3772f', '#55506a');
const BOOTS = new Color('#15110f');
const pick = (from: readonly Color[], part: number): Color => from[Math.floor(part * from.length)]!;

/** Shapes are baked white, so each person's own colour can be painted over them. Brows and mouth are darker skin. */
const WHITE = { coat: '#ffffff', trousers: '#ffffff', skin: '#ffffff', hair: '#ffffff' };
const FACE = { skin: '#ffffff', hair: '#5a4a42', scrape: '#b98078' };
const FACE_PARTS = ['skin', 'hair', 'scrape'];

/** Size, height above the hip and distance back of far-away hair, one row for each of HAIRSTYLES. */
const FAR_HAIR = [
  [0.18, 0.15, 0.21, 0.83, 0.01],
  [0.18, 0.15, 0.25, 0.83, 0.03],
  [0.185, 0.27, 0.19, 0.77, 0.03],
  [0.185, 0.14, 0.22, 0.845, 0],
  [0.19, 0.11, 0.25, 0.835, -0.01],
] as const;

/** One draw call for each of these, and 14 in all. Those with nobody in them cost nothing. */
function makeParts(nodes: Nodes, material: MeshStandardMaterial) {
  const own: BufferGeometry[] = [];
  const mine = (g: BufferGeometry) => {
    own.push(g);
    return g;
  };
  const baked = (name: string, piece: Omit<Piece, 'palette'>, palette = WHITE as Record<string, string>) => bake(nodes, `crowd-${name}`, [{ ...piece, palette }]);
  const make = (shape: BufferGeometry, each: number) => {
    const mesh = new InstancedMesh(shape, material, MAX_PEDESTRIANS * each);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(mesh.count * 3).fill(1), 3);
    mesh.instanceColor.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.count = 0;
    return mesh;
  };
  const parts = {
    torso: make(baked('torso', { model: 'upper', without: FACE_PARTS }), 1),
    head: make(baked('head', { model: 'upper', only: FACE_PARTS }, FACE), 1),
    sleeve: make(baked('sleeve', { model: 'arm', without: ['skin'] }), 2),
    hand: make(baked('hand', { model: 'arm', only: ['skin'] }), 2),
    thigh: make(baked('thigh', { model: 'thigh' }), 2),
    shin: make(baked('shin', { model: 'shin' }), 2),
    hair: HAIRSTYLES.map((style) => make(baked(`hair-${style}`, { model: `hair-${style}` }), 1)),
    umbrella: make(mine(umbrella()), 1),
    farTorso: make(mine(simplify(baked('far-torso', { model: 'upper', only: ['coat', 'white'] }), 0.045)), 1),
    // Far away: head, neck, hair, a hat of two, and five for each side.
    post: make(mine(roundedPost()), 15),
  };
  const { hair, ...rest } = parts;
  return { parts, own, all: [...Object.values(rest), ...hair] };
}
type Parts = ReturnType<typeof makeParts>['parts'];

const flat = new Matrix4();
const root = new Matrix4();
const body = new Matrix4();
const limb = new Matrix4();
const lower = new Matrix4();
const joint = new Matrix4();
const shaped = new Matrix4();
const tilt = new Matrix4();

/** `into` = `parent`, moved to a joint and swung there. */
function hang(into: Matrix4, parent: Matrix4, x: number, y: number, swing: number): void {
  joint.makeRotationX(swing).setPosition(x, y, 0);
  into.multiplyMatrices(parent, joint);
}

/** Adds one more copy of a shape to this frame. */
function put(mesh: InstancedMesh, where: Matrix4, colour: Color): void {
  const n = mesh.count++;
  where.toArray(mesh.instanceMatrix.array, n * 16);
  colour.toArray(mesh.instanceColor!.array, n * 3);
}

/** The same, made thicker or thinner. */
function putWide(mesh: InstancedMesh, where: Matrix4, wide: number, colour: Color): void {
  put(mesh, shaped.copy(where).multiply(joint.makeScale(wide, 1, wide)), colour);
}

/** A rounded post of this size, with its middle at x, y, z. */
function putPost(mesh: InstancedMesh, where: Matrix4, w: number, h: number, d: number, x: number, y: number, z: number, colour: Color): void {
  put(mesh, shaped.copy(where).multiply(joint.makeScale(w, h, d).setPosition(x, y, z)), colour);
}

export function Pedestrians() {
  const nodes = useModels();
  const crowd = useMemo(() => {
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    return { material, ...makeParts(nodes, material) };
  }, [nodes]);
  useEffect(() => () => {
    for (const mesh of crowd.all) mesh.dispose();
    for (const shape of crowd.own) shape.dispose();
    crowd.material.dispose();
  }, [crowd]);

  const state = useRef<{ sim: PedestrianSim; cars: Danger[]; count: number; add: (car: LifeCar) => void; far: boolean[] } | null>(null);

  useEffect(() => {
    const cars: Danger[] = [];
    const s = {
      sim: new PedestrianSim(Math.random, life.noise.n),
      cars,
      count: 0,
      add: (car: LifeCar) => { cars[s.count++] = car; },
      far: new Array<boolean>(MAX_PEDESTRIANS).fill(true),
    };
    state.current = s;
    return () => {
      for (const p of s.sim.people) life.people.delete(p.id);
      state.current = null;
    };
  }, [crowd]);

  const own = useRef<Danger>({ x: 0, y: 0, z: 0, yaw: 0, speed: 0 });

  useFrame(({ camera }, delta) => {
    const s = state.current;
    if (!s || !isLive()) return;
    const start = performance.now();
    s.count = 0;
    life.cars.forEach(s.add);
    const { car } = session;
    const { driving } = useGame.getState();
    if (car && driving) {
      const o = own.current;
      o.x = car.drawn.x;
      o.y = car.drawn.y;
      o.z = car.drawn.z;
      o.yaw = car.yaw;
      o.speed = car.speed;
      s.cars[s.count++] = o;
    }
    s.sim.update(Math.min(delta, 0.1), readout.x, readout.z, s.cars, s.count, life.noise, driving ? null : readout.y);
    const { people } = s.sim;
    for (const mesh of crowd.all) mesh.count = 0;
    const eye = camera.position;
    for (let i = 0; i < people.length; i++) {
      const p = people[i]!;
      if (!p.active) {
        life.people.delete(p.id);
        continue;
      }
      if (!life.people.has(p.id)) life.people.set(p.id, p);
      const far = isFar(Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z), s.far[i]!);
      s.far[i] = far;
      draw(crowd.parts, p, far);
    }
    for (const mesh of crowd.all) {
      if (mesh.count === 0) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
    life.aiMs += performance.now() - start;
  });

  return <>{crowd.all.map((mesh) => <primitive key={mesh.uuid} object={mesh} />)}</>;
}

function draw(parts: Parts, p: Pedestrian, far: boolean): void {
  const { look } = p;
  const { width } = look;
  const coat = pick(COATS, look.coat);
  const trousers = pick(TROUSERS, look.trousers);
  const skin = pick(SKINS, look.skin);
  const cloth = pick(CLOTHS, look.cloth);
  const hair = look.hair >= FIRST_CAP ? cloth : pick(HAIRS, look.hairColour);
  // Whoever is down or arrested lets go of the umbrella.
  const holds = look.umbrella && p.mood !== 'down' && p.mood !== 'arrested';

  flat.makeRotationY(p.yaw).setPosition(p.x, p.y, p.z);
  root.makeRotationY(p.yaw);
  if (p.fall > 0) root.multiply(joint.makeRotationX((-p.fall * Math.PI) / 2));
  root.multiply(joint.makeScale(look.height, look.height, look.height));
  // Lying down, the body rests on its front instead of sinking half into the ground.
  root.setPosition(p.x, p.y + p.fall * 0.16 * look.height * width, p.z);

  const reach = Math.min(0.75, p.gait * 0.2 * look.step);
  const swing = Math.sin(p.stride) * reach;
  const hip = hipHeight(swing, width);
  const bend = look.lean + reach * 0.12;
  hang(body, root, 0, hip, -bend);

  if (far) {
    putWide(parts.farTorso, body, width, coat);
    putPost(parts.post, body, 0.1, 0.24, 0.11, 0, 0.62, 0, skin);
    putPost(parts.post, body, 0.155, 0.22, 0.19, 0, 0.785, -0.01, skin);
    const [w, h, d, y, z] = FAR_HAIR[look.hair]!;
    putPost(parts.post, body, w, h, d, 0, y, z, hair);
  } else {
    putWide(parts.torso, body, width, coat);
    put(parts.head, body, skin);
    put(parts.hair[look.hair]!, body, hair);
  }
  if (look.hat) {
    putPost(parts.post, body, 0.205, 0.17, 0.245, 0, 0.895, 0, cloth);
    putPost(parts.post, body, 0.36, 0.02, 0.39, 0, 0.845, 0, cloth);
  }

  for (let k = 0; k < 2; k++) {
    const side = k ? 1 : -1;
    const carries = holds && k === 1;
    // Hands up when arrested. Otherwise arms hang straight down, however bent the back is.
    const arm = p.mood === 'arrested' ? 2.8 : carries ? 1.25 : side * swing * 0.9 * look.arms + bend;
    hang(limb, body, side * 0.2 * width, SHOULDER, arm);
    if (far) {
      putPost(parts.post, limb, 0.115 * width, 0.56, 0.135 * width, 0, -0.225, -0.005, coat);
      putPost(parts.post, limb, 0.042, 0.19, 0.085, 0, -0.575, -0.04, skin);
    } else {
      putWide(parts.sleeve, limb, width, coat);
      put(parts.hand, limb, skin);
    }
    if (carries) {
      // Held in the fist, leaning back over the head.
      tilt.makeRotationX(0.3 + bend - arm).setPosition(0, -0.6, -0.04);
      put(parts.umbrella, shaped.multiplyMatrices(limb, tilt).multiply(joint.makeRotationZ(0.14)), cloth);
    }
    hang(limb, root, side * 0.1 * width, hip, thighAngle(side, swing));
    hang(lower, limb, 0, -KNEE, kneeAngle(side, swing));
    if (far) {
      putPost(parts.post, limb, 0.18 * width, 0.5, 0.2 * width, 0, -0.2, 0, trousers);
      putPost(parts.post, lower, 0.12 * width, 0.39, 0.155 * width, 0, -0.165, 0, trousers);
      putPost(parts.post, lower, 0.1 * width, 0.13, 0.27 * width, 0, -0.365, -0.06 * width, BOOTS);
    } else {
      putWide(parts.thigh, limb, width, trousers);
      putWide(parts.shin, lower, width, trousers);
    }
  }

  if (look.umbrella && !holds) {
    // On the ground beside them, resting on the end of the handle and the rim.
    put(parts.umbrella, shaped.multiplyMatrices(flat, tilt.makeRotationZ(-Math.PI / 3).setPosition(0.35, 0.05, 0)), cloth);
  }
}
