'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { DoubleSide, ExtrudeGeometry, type Group, type Mesh, type MeshBasicMaterial, type PerspectiveCamera, Shape, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GhostScene } from '@/content/schema';
import { damp } from '../core/cameraRig';
import { night } from '../core/night';
import { shot } from '../core/shot';
import { nightSound } from '../core/sound';
import { type GhostHandle, GhostPerson, type Pose } from '../player/RealPerson';
import { KNEELING } from './KneelingMan';
import { BODY, PIER, WATER_LEVEL, WINCH } from './pier9';

/** The night, as Riya imagines it. A pale figure acts out each answer, and the wrong ones do not fit what she has seen. */

const HANDS_DOWN = { upperarm_l: [0.05, 0, 0.02], upperarm_r: [0.05, 0, -0.02], lowerarm_l: [0.12], lowerarm_r: [0.12] } as const;
const LEGS = { thigh_l: [0], thigh_r: [0], calf_l: [0], calf_r: [0], foot_l: [0], foot_r: [0], pelvis: [0], spine_01: [0], spine_02: [0], spine_03: [0], neck_01: [0], head: [0] } as const;
const STAND: Pose = { joints: { ...LEGS, ...HANDS_DOWN } };
/** Carried by the chest: everything else hangs. */
const HANG: Pose = {
  joints: {
    ...LEGS, ...HANDS_DOWN, neck_01: [-0.4], head: [-0.55], spine_03: [-0.12], thigh_l: [0.16], thigh_r: [0.05], calf_l: [-0.3], calf_r: [-0.18],
    foot_l: [-0.7], foot_r: [-0.7], upperarm_l: [0.1, 0, 0.1], upperarm_r: [0.02, 0, -0.1],
  },
};
const REACH_UP: Pose = { joints: { ...STAND.joints, upperarm_l: [2.6], upperarm_r: [2.35], lowerarm_l: [0.35], lowerarm_r: [0.5], neck_01: [0.2], head: [0.3] } };
const SHOW_HANDS: Pose = { joints: { ...STAND.joints, upperarm_l: [1.5], upperarm_r: [1.5], lowerarm_l: [1.1], lowerarm_r: [1.1] } };
const BEAT: Pose = { joints: { ...STAND.joints, upperarm_l: [1.7], upperarm_r: [1.7], lowerarm_l: [0.9], lowerarm_r: [0.9], spine_02: [-0.08] } };
const BEND: Pose = { joints: { ...STAND.joints, spine_01: [-0.3], spine_02: [-0.3], spine_03: [-0.2], upperarm_l: [1.15], upperarm_r: [1.15], lowerarm_l: [0.3], lowerarm_r: [0.3], neck_01: [0.25] } };
const LIE: Pose = { joints: { ...HANG.joints, neck_01: [0], head: [0], foot_l: [-0.3], foot_r: [-0.3] } };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** 0 before `from`, 1 after `to`, and smooth in between. */
const ease = (t: number, from: number, to: number) => {
  const x = clamp01((t - from) / (to - from));
  return x * x * (3 - 2 * x);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

type Place = readonly [number, number, number];
/** Where the camera is, and what it looks at. */
const VIEWS: Record<GhostScene | 'wait', { eye: Place; at: Place }> = {
  wait: { eye: [-2.9, 1.65, -58.3], at: [0.6, 0.7, -61.4] },
  fall: { eye: [-4.6, 1.5, -66.4], at: [-1.4, -0.5, -62.6] },
  sea: { eye: [-0.9, 2.1, -59.4], at: [1.6, -1.2, -76] },
  wall: { eye: [-4.7, 1.5, -57.7], at: [-2.1, 1.1, -60.2] },
  climb: { eye: [-4.9, 1.7, -63.6], at: [-1.7, 0.1, -61.3] },
  boat: { eye: [-4.2, 1.9, -67.2], at: [-0.9, -1.3, -62.6] },
  winch: { eye: [0.4, 1.5, -66.6], at: [3, 0.2, -62] },
  run: { eye: [-2.9, 1.5, -63.4], at: [0, 0.8, -59.8] },
  slump: { eye: [-1.9, 1.2, -63.6], at: [0.2, 0.5, -61.1] },
  stay: { eye: [-1.7, 1.1, -63.3], at: [0.2, 0.6, -61.1] },
  whole: { eye: [-1.4, 1.5, -66.4], at: [1.7, 0.4, -61.6] },
};
const LAST_VIEW = { eye: [-1.9, 1.35, -63.4], at: [0.35, 0.95, -60.9] } as const;

/** Where the rope of the winch comes down, and how high it hangs him. */
const ROPE = { x: WINCH.x - 0.2, z: WINCH.z - 1.28, top: 1.86 } as const;
const LIFTED = 0.12;
const CHEST = 1.35;
const WALL_Z = -60.75;
const WALL_X = -2.1;
const EDGE = PIER.north;
const STEPS: readonly Place[] = Array.from({ length: 7 }, (_, i) => [-1.7 + i * 0.27, 0.012, EDGE + 0.5 + i * 0.02 + (i % 2) * 0.2] as const);

/** Sounds, by scene and by second. */
const SOUNDS: Partial<Record<GhostScene | 'wait', readonly (readonly [number, Parameters<typeof nightSound>[0]])[]>> = {
  fall: [[1.9, 'water'], [3.4, 'water']],
  sea: [[0.3, 'water'], [2.8, 'water']],
  wall: [[1.6, 'beat'], [2.2, 'beat'], [2.8, 'beat'], [3.4, 'beat'], [4, 'beat'], [4.6, 'beat']],
  climb: [[0.2, 'water'], [2.4, 'steps'], [2.9, 'steps'], [3.4, 'steps']],
  boat: [[0.2, 'water'], [2.6, 'water']],
  winch: [[0.3, 'water'], [0.8, 'rope'], [2.6, 'rope'], [4.2, 'rope']],
  run: [[1.5, 'steps'], [1.8, 'steps'], [2.1, 'steps'], [2.4, 'steps']],
  slump: [[4.3, 'fall']],
  whole: [[0.3, 'water'], [0.8, 'rope'], [2.6, 'rope'], [4.2, 'rope'], [10.4, 'steps'], [11.1, 'steps']],
};

/** An open rowing boat, seen from above: a pointed bow towards the pier, low sides and a floor. */
function makeHull() {
  const outline = (inset: number) => {
    const [w, bow, stern] = [0.72 - inset, 2.1 - inset * 2, -1.5 + inset];
    const s = new Shape();
    s.moveTo(-w * 0.8, stern).lineTo(w * 0.8, stern).quadraticCurveTo(w * 1.15, 0.2, 0, bow).quadraticCurveTo(-w * 1.15, 0.2, -w * 0.8, stern);
    return s;
  };
  const sides = outline(0);
  sides.holes.push(outline(0.07));
  const flat = { bevelEnabled: false, curveSegments: 14 };
  const parts = [new ExtrudeGeometry(sides, { ...flat, depth: 0.42 }), new ExtrudeGeometry(outline(0.05), { ...flat, depth: 0.05 }).translate(0, 0, 0.37)];
  const hull = mergeGeometries(parts)!.rotateX(Math.PI / 2).translate(0, 0.42, 0);
  for (const p of parts) p.dispose();
  return hull;
}

const target = new Vector3();

export function NightGhost() {
  const him = useRef<Group>(null);
  const other = useRef<Group>(null);
  const man = useRef<GhostHandle>(null);
  const stranger = useRef<GhostHandle>(null);
  const wall = useRef<Mesh>(null);
  const boat = useRef<Group>(null);
  const rope = useRef<Mesh>(null);
  const handle = useRef<Mesh>(null);
  const steps = useRef<Group>(null);
  const heard = useRef({ scene: '', time: 0 });
  const hull = useMemo(makeHull, []);
  useEffect(() => () => hull.dispose(), [hull]);

  useEffect(() => {
    night.on = true;
    const eye = new Vector3().fromArray(VIEWS.wait.eye);
    const at = new Vector3().fromArray(VIEWS.wait.at);
    let scene: string = night.scene;
    shot.current = (camera: PerspectiveCamera, dt) => {
      const last = night.scene === 'whole' && night.time > 8;
      const view = last ? LAST_VIEW : VIEWS[night.scene];
      // A new scene is a cut. Only the last one, and the way back, are slow moves.
      if (scene !== night.scene && night.scene !== 'wait') {
        eye.fromArray(view.eye);
        at.fromArray(view.at);
      }
      scene = night.scene;
      const [ex, ey, ez] = view.eye;
      const [ax, ay, az] = view.at;
      eye.set(damp(eye.x, ex, 1.4, dt), damp(eye.y, ey, 1.4, dt), damp(eye.z, ez, 1.4, dt));
      at.set(damp(at.x, ax, 1.4, dt), damp(at.y, ay, 1.4, dt), damp(at.z, az, 1.4, dt));
      camera.position.copy(eye);
      camera.lookAt(target.copy(at));
    };
    return () => {
      night.on = false;
      night.scene = 'wait';
      shot.current = null;
    };
  }, []);

  useFrame((_, dt) => {
    // A slow frame must not skip a part of the scene.
    night.time += Math.min(dt, 0.1);
    const { scene, time: t } = night;
    const h = heard.current;
    if (h.scene !== scene || t < h.time) h.time = -1;
    for (const [second, sound] of SOUNDS[scene] ?? []) if (second > h.time && second <= t) nightSound(sound);
    h.scene = scene;
    h.time = t;

    const m = man.current;
    const s = stranger.current;
    if (!m || !s) return;
    const g = him.current!;
    const o = other.current!;
    g.rotation.set(0, 0, 0);
    o.rotation.set(0, 0, 0);
    m.hands(0);
    s.fade(0);
    let ropeTo: number | null = null;
    const shown = { wall: 0, boat: 0, steps: 0 };
    const solid = 0.9;

    /** Up out of the sea on the rope, across, and down onto his knees. Ends after 7 seconds. */
    const lift = () => {
      const up = ease(t, 0.7, 4.4);
      const over = ease(t, 4.4, 6);
      const down = ease(t, 5.7, 7);
      g.position.set(mix(ROPE.x, BODY.x, over), mix(WATER_LEVEL - 1.6, LIFTED, up) * (1 - down), mix(ROPE.z, BODY.z, over));
      g.rotation.y = Math.sin(t * 0.9) * 0.35 * (1 - over);
      m.pose(HANG, KNEELING, down);
      m.fade(solid);
      m.hands(1);
      if (over < 0.25) ropeTo = g.position.y + CHEST;
      handle.current!.rotation.x = -Math.min(t, 4.4) * 4.2;
    };

    switch (scene) {
      case 'wait':
        g.position.set(BODY.x, 0, BODY.z);
        m.pose(KNEELING);
        m.fade(solid * ease(t, 0, 1.2));
        m.hands(1);
        break;
      case 'fall': {
        const drop = clamp01((t - 1.1) / 0.85);
        const back = ease(t, 2.8, 4);
        g.position.set(-1.4, back > 0 ? mix(WATER_LEVEL - 1.8, WATER_LEVEL - 0.75, back) + Math.sin(t * 2) * 0.05 : -(drop * drop) * 4, EDGE - 0.25 - drop * 0.6);
        // Over the edge head first, and then upright in the water with his face to us.
        g.rotation.set(back > 0 ? 0 : -ease(t, 0.5, 1.5) * 1.5, 0, 0);
        m.pose(STAND, SHOW_HANDS, back > 0 ? back : 0);
        m.fade(solid * (back > 0 ? back : ease(t, 0, 0.5) * (1 - ease(t, 1.9, 2.1))));
        break;
      }
      case 'sea':
        g.position.set(1.6, WATER_LEVEL - 1.15 + Math.sin(t * 1.6) * 0.16, -74 - t * 0.35);
        g.rotation.y = Math.PI;
        m.pose(REACH_UP);
        m.set('upperarm_l', 2.6 + Math.sin(t * 3) * 0.35);
        m.set('upperarm_r', 2.4 + Math.cos(t * 2.6) * 0.35);
        m.fade(solid * ease(t, 0, 0.8) * (1 - ease(t, 4, 5.4) * 0.75));
        break;
      case 'wall': {
        const beat = t > 1.4 && t < 5;
        shown.wall = ease(t, 0.1, 1.3);
        g.position.set(WALL_X, 0, WALL_Z + 0.52);
        m.pose(STAND, BEAT, ease(t, 0.8, 1.4));
        if (beat) {
          m.set('lowerarm_l', 0.9 + Math.sin(t * 10.4) * 0.5);
          m.set('lowerarm_r', 0.9 - Math.sin(t * 10.4) * 0.5);
        }
        m.fade(solid * ease(t, 0, 0.6));
        m.hands(ease(t, 1.6, 4.2));
        break;
      }
      case 'climb': {
        const up = ease(t, 0.3, 2.2);
        const walk = ease(t, 2.3, 4);
        g.position.set(mix(-1.7, 0, walk), mix(-1.9, 0, up), mix(EDGE - 0.35, EDGE + 0.62, ease(t, 1.6, 2.3)));
        g.rotation.y = mix(Math.PI, -Math.PI / 2, ease(t, 2.1, 2.5));
        m.pose(REACH_UP, STAND, ease(t, 1.4, 2.4));
        if (walk > 0 && walk < 1) {
          m.set('thigh_l', Math.sin(t * 7) * 0.4);
          m.set('thigh_r', -Math.sin(t * 7) * 0.4);
        }
        m.fade(solid * ease(t, 0, 0.6) * (1 - ease(t, 4, 5)));
        shown.steps = 1 - ease(t, 4.2, 5.8);
        steps.current!.children.forEach((step, i) => (step.visible = walk > i / STEPS.length));
        break;
      }
      case 'boat': {
        const come = ease(t, 0, 2);
        const rock = Math.sin(t * 1.8);
        shown.boat = 1;
        boat.current!.position.set(-0.9, WATER_LEVEL + 0.12 + rock * 0.05, mix(-68, EDGE - 1.1, come));
        boat.current!.rotation.set(rock * 0.03, 0, rock * 0.05);
        const { x, y, z } = boat.current!.position;
        g.position.set(x, y + 0.28, z + 0.35);
        g.rotation.x = Math.PI / 2;
        m.pose(LIE);
        m.fade(solid * ease(t, 0, 0.6));
        o.position.set(x, y + 0.1, z + 0.75);
        o.rotation.y = Math.PI;
        s.pose(STAND, REACH_UP, ease(t, 2, 2.8));
        if (t > 2.8) s.set('upperarm_l', 2.6 + Math.sin(t * 4) * 0.2);
        s.fade(ease(t, 0, 0.6));
        break;
      }
      case 'winch':
        lift();
        break;
      case 'run': {
        const up = ease(t, 0.5, 1.4);
        const gone = Math.max(0, t - 1.4);
        g.position.set(BODY.x - gone * 0.7, 0, BODY.z + gone * 2.9);
        g.rotation.y = Math.PI * ease(t, 1, 1.6);
        m.pose(KNEELING, STAND, up);
        if (gone > 0) {
          const swing = Math.sin(t * 10);
          m.set('thigh_l', 0.2 + swing * 0.7);
          m.set('thigh_r', 0.2 - swing * 0.7);
          m.set('calf_l', -0.6 + swing * 0.4);
          m.set('calf_r', -0.6 - swing * 0.4);
          m.set('upperarm_l', -swing * 0.6);
          m.set('upperarm_r', swing * 0.6);
          m.set('spine_01', -0.2);
        }
        m.fade(solid * (1 - ease(t, 3, 4.2)));
        break;
      }
      case 'slump': {
        const tip = ease(t, 1.2, 4.4);
        g.position.set(BODY.x - tip * 0.1, tip * 0.16, BODY.z);
        g.rotation.z = tip * tip * 1.42;
        m.pose(KNEELING);
        m.set('head', -0.2, 0, tip * 0.35);
        m.fade(solid);
        break;
      }
      case 'stay':
        g.position.set(BODY.x, 0, BODY.z);
        m.pose(KNEELING);
        m.fade(solid);
        m.hands(1);
        break;
      case 'whole': {
        if (t < 7) lift();
        else {
          g.position.set(BODY.x, 0, BODY.z);
          m.pose(KNEELING);
          m.fade(solid);
          m.hands(1);
        }
        // Somebody without a face steps back to look, and is not quite satisfied.
        const back = ease(t, 9.8, 11.4) - ease(t, 13, 14);
        o.position.set(BODY.x + 0.75 + back * 0.35, 0, BODY.z + 0.42 + back * 0.75);
        o.rotation.y = 0.75;
        s.pose(BEND, STAND, ease(t, 9.6, 10.6) - ease(t, 14, 14.6));
        s.set('head', 0, 0, (ease(t, 11.6, 12.3) - ease(t, 12.9, 13.5)) * 0.4);
        if (t > 9.8 && t < 11.4) s.set('thigh_l', Math.sin((t - 9.8) * 7.8) * 0.2);
        s.fade(ease(t, 6.6, 8.4));
        // The shoulder is put straight.
        g.rotation.z = 0.045 * (1 - ease(t, 14.8, 15.4)) * ease(t, 6, 7);
        break;
      }
    }

    const show = (mesh: Mesh, amount: number) => {
      mesh.visible = amount > 0.01;
      (mesh.material as MeshBasicMaterial).opacity = amount;
    };
    show(wall.current!, shown.wall * 0.85);
    wall.current!.position.y = -1.3 + shown.wall * 2.6;
    boat.current!.visible = shown.boat > 0;
    steps.current!.visible = shown.steps > 0.01;
    for (const step of steps.current!.children) ((step as Mesh).material as MeshBasicMaterial).opacity = shown.steps * 0.75;
    rope.current!.visible = ropeTo !== null;
    handle.current!.visible = scene === 'winch' || (scene === 'whole' && t < 7);
    if (ropeTo !== null) {
      rope.current!.position.y = (ROPE.top + ropeTo) / 2;
      rope.current!.scale.y = Math.max(0.01, ROPE.top - ropeTo);
    }
  });

  const pale = { color: '#a9c4d6', transparent: true, fog: false } as const;
  return (
    <>
      <group ref={him}>
        <GhostPerson ref={man} who="ilan" />
      </group>
      <group ref={other}>
        <GhostPerson ref={stranger} who="ilan" shadow />
      </group>
      <mesh ref={wall} position={[WALL_X, 0, WALL_Z - 0.1]} visible={false}>
        <boxGeometry args={[3, 2.6, 0.18]} />
        <meshBasicMaterial color="#39444a" transparent fog={false} />
      </mesh>
      <group ref={boat} visible={false}>
        <mesh geometry={hull}>
          <meshStandardMaterial {...pale} color="#8fa9b8" emissive="#3d5260" emissiveIntensity={0.7} roughness={1} opacity={0.85} side={DoubleSide} />
        </mesh>
      </group>
      <mesh ref={rope} position={[ROPE.x, 0, ROPE.z]} visible={false} renderOrder={19}>
        <cylinderGeometry args={[0.018, 0.018, 1, 6]} />
        <meshBasicMaterial {...pale} />
      </mesh>
      <group position={[WINCH.x + 0.225, 0.94, WINCH.z]}>
        <mesh ref={handle} visible={false}>
          <boxGeometry args={[0.035, 0.44, 0.045]} />
          <meshBasicMaterial {...pale} />
        </mesh>
      </group>
      <group ref={steps} visible={false}>
        {STEPS.map((p, i) => (
          <mesh key={i} position={p} rotation={[-Math.PI / 2, 0, Math.PI / 2]} scale={[1, 2.5, 1]}>
            <circleGeometry args={[0.055, 14]} />
            <meshBasicMaterial {...pale} side={DoubleSide} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </>
  );
}
