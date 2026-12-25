'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three';
import { readout } from '../core/readout';
import { session } from '../core/session';
import { isLive, useGame } from '../core/store';
import { type Piece, bake, useModels } from '../world/models';
import { type LifeCar, MAX_PEDESTRIANS, life } from './life';
import { type Danger, type Pedestrian, PedestrianSim } from './pedestrianSim';

const HIP = 0.86;
const KNEE = 0.43;
const COATS = ['#4b5a68', '#7a3b34', '#3f5a48', '#8a7a58', '#2f3440', '#8b8f94', '#5b4468', '#a0623a', '#35607a', '#b3a58c'];
const TROUSERS = ['#22252a', '#2d3a4e', '#4a4238', '#3a3d42', '#5a5348'];
const SKINS = ['#e0b796', '#c99a78', '#a87550', '#7a5036', '#553625'];
const HAIRS = ['#17110e', '#3a2618', '#6b4a2c', '#8f8a84', '#a8854e'];

/** Shapes are baked white, so each person's own colour can be painted over them. */
const WHITE = { coat: '#ffffff', trousers: '#ffffff', skin: '#ffffff', hair: '#ffffff' };

const root = new Matrix4();
const body = new Matrix4();
const limb = new Matrix4();
const joint = new Matrix4();
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/** `into` = `parent`, moved to a joint and swung there. */
function hang(into: Matrix4, parent: Matrix4, x: number, y: number, swing: number): void {
  joint.makeRotationX(swing).setPosition(x, y, 0);
  into.multiplyMatrices(parent, joint);
}

export function Pedestrians() {
  const nodes = useModels();
  const crowd = useMemo(() => {
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    const make = (name: string, each: number, piece: Omit<Piece, 'palette'>) => {
      const mesh = new InstancedMesh(bake(nodes, `crowd-${name}`, [{ ...piece, palette: WHITE }]), material, MAX_PEDESTRIANS * each);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      for (let i = 0; i < mesh.count; i++) {
        mesh.setMatrixAt(i, HIDDEN);
        mesh.setColorAt(i, new Color('#ffffff'));
      }
      return mesh;
    };
    const parts = {
      torso: make('torso', 1, { model: 'upper', without: ['skin'] }),
      head: make('head', 1, { model: 'upper', only: ['skin'] }),
      hair: make('hair', 1, { model: 'hair-short' }),
      sleeve: make('sleeve', 2, { model: 'arm', without: ['skin'] }),
      hand: make('hand', 2, { model: 'arm', only: ['skin'] }),
      thigh: make('thigh', 2, { model: 'thigh' }),
      shin: make('shin', 2, { model: 'shin' }),
    };
    return { material, parts, all: Object.values(parts) };
  }, [nodes]);
  useEffect(() => () => {
    for (const mesh of crowd.all) mesh.dispose();
    crowd.material.dispose();
  }, [crowd]);

  const state = useRef<{ sim: PedestrianSim; cars: Danger[]; count: number; add: (car: LifeCar) => void; dressed: number[] } | null>(null);

  useEffect(() => {
    const cars: Danger[] = [];
    const s = {
      sim: new PedestrianSim(Math.random, life.noise.n),
      cars,
      count: 0,
      add: (car: LifeCar) => { cars[s.count++] = car; },
      dressed: new Array<number>(MAX_PEDESTRIANS).fill(0),
    };
    state.current = s;
    return () => {
      for (const p of s.sim.people) life.people.delete(p.id);
      state.current = null;
    };
  }, [crowd]);

  const own = useRef<Danger>({ x: 0, y: 0, z: 0, yaw: 0, speed: 0 });

  useFrame((_, delta) => {
    const s = state.current;
    if (!s || !isLive()) return;
    const start = performance.now();
    s.count = 0;
    life.cars.forEach(s.add);
    const { car } = session;
    if (car && useGame.getState().driving) {
      const o = own.current;
      o.x = car.drawn.x;
      o.y = car.drawn.y;
      o.z = car.drawn.z;
      o.yaw = car.yaw;
      o.speed = car.speed;
      s.cars[s.count++] = o;
    }
    s.sim.update(Math.min(delta, 0.1), readout.x, readout.z, s.cars, s.count, life.noise);
    const { people } = s.sim;
    for (let i = 0; i < people.length; i++) {
      const p = people[i]!;
      if (!p.active) life.people.delete(p.id);
      else if (!life.people.has(p.id)) life.people.set(p.id, p);
      if (p.active && s.dressed[i] !== p.life) {
        s.dressed[i] = p.life;
        dress(crowd.parts, i);
      }
      pose(crowd.parts, i, p);
    }
    for (const mesh of crowd.all) mesh.instanceMatrix.needsUpdate = true;
    life.aiMs += performance.now() - start;
  });

  return <>{crowd.all.map((mesh) => <primitive key={mesh.uuid} object={mesh} />)}</>;
}

type Parts = Record<'torso' | 'head' | 'hair' | 'sleeve' | 'hand' | 'thigh' | 'shin', InstancedMesh>;

const paint = new Color();
const pick = (from: readonly string[]) => paint.set(from[Math.floor(Math.random() * from.length)]!);

function colourPair(mesh: InstancedMesh, i: number): void {
  mesh.setColorAt(i * 2, paint);
  mesh.setColorAt(i * 2 + 1, paint);
  mesh.instanceColor!.needsUpdate = true;
}

function colourOne(mesh: InstancedMesh, i: number): void {
  mesh.setColorAt(i, paint);
  mesh.instanceColor!.needsUpdate = true;
}

/** New clothes for somebody new. */
function dress(parts: Parts, i: number): void {
  pick(COATS);
  colourOne(parts.torso, i);
  colourPair(parts.sleeve, i);
  pick(TROUSERS);
  colourPair(parts.thigh, i);
  colourPair(parts.shin, i);
  pick(SKINS);
  colourOne(parts.head, i);
  colourPair(parts.hand, i);
  pick(HAIRS);
  colourOne(parts.hair, i);
}

function pose(parts: Parts, i: number, p: Pedestrian): void {
  if (!p.active) {
    root.copy(HIDDEN);
  } else {
    root.makeRotationY(p.yaw);
    if (p.fall > 0) root.multiply(joint.makeRotationX((-p.fall * Math.PI) / 2));
    // Lying down, the body rests on its front instead of sinking half into the ground.
    root.setPosition(p.x, p.y + p.fall * 0.16, p.z);
  }
  const reach = Math.min(0.75, p.speed * 0.2);
  const swing = Math.sin(p.stride) * reach;
  const hip = HIP + Math.abs(Math.cos(p.stride)) * reach * 0.05;
  hang(body, root, 0, hip, -reach * 0.12);
  parts.torso.setMatrixAt(i, body);
  parts.head.setMatrixAt(i, body);
  parts.hair.setMatrixAt(i, body);
  for (let k = 0; k < 2; k++) {
    const s = k ? 1 : -1;
    const n = i * 2 + k;
    // Hands up when arrested.
    hang(limb, body, s * 0.2, 0.415, p.mood === 'arrested' ? 2.8 : s * swing * 0.9);
    parts.sleeve.setMatrixAt(n, limb);
    parts.hand.setMatrixAt(n, limb);
    hang(limb, root, s * 0.1, hip, -s * swing);
    parts.thigh.setMatrixAt(n, limb);
    hang(body2, limb, 0, -KNEE, -Math.max(0, s * swing) * 1.1);
    parts.shin.setMatrixAt(n, body2);
  }
}

const body2 = new Matrix4();
