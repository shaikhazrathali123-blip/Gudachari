'use client';

import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  type BufferGeometry,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry as Geometry,
  CanvasTexture,
  CylinderGeometry,
  type InstancedMesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GroundMarks } from './GroundMarks';
import { Hut } from './Hut';
import { PierDetails } from './PierDetails';
import { weathered } from './weathered';
import { useSettings } from '../core/store';
import { focus } from '../core/focus';
import { PoliceCars } from '../vehicles/PoliceCars';
import { DawnSky } from './DawnSky';
import { Dockside } from './Dockside';
import { type GlowPoint, Glows } from './Glows';
import { NO_REFLECTION, Reflections } from './Reflections';
import { Sea } from './Sea';
import { Storm } from './Storm';
import { TideStaffs } from './ninthLine';
import { deckTexture, fenceTexture, roadTexture, tapeTexture, yardTexture } from './groundTextures';
import { at } from './models';
import {
  BOAT, CRANES, HUT, LAMPS, PIER, PIER_BOXES, POLICE_CARS, ROAD, ROAD_LINE,
  TAPE, WALLS, WATER_LEVEL, WORK_LIGHT, YARD, beside,
} from './pier9';
import { wetMaterial } from './wet';

function flat(width: number, depth: number, x: number, z: number, metres: number): BufferGeometry {
  const g = new PlaneGeometry(width, depth);
  g.rotateX(-Math.PI / 2);
  g.translate(x, 0, z);
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / metres, p.getZ(i) / metres);
  return g;
}

function roadShape(): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  ROAD_LINE.forEach((p, i) => {
    for (const side of [-1, 1]) {
      const [x, z] = beside(p, side * ROAD.wall);
      position.push(x, 0.004, z);
      uv.push((side + 1) / 2, p.along / 13);
    }
    if (i > 0) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  });
  const g = new Geometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function Ground({ light }: { light: boolean }) {
  const parts = useMemo(() => {
    const ripples = !light;
    const road = wetMaterial({ map: roadTexture(), roughness: 0.55, puddles: 0.62, ripples });
    road.polygonOffset = true;
    road.polygonOffsetFactor = road.polygonOffsetUnits = -2;
    return [
      { shape: roadShape(), material: road },
      {
        shape: flat(YARD.halfWidth * 2, YARD.south, 0, YARD.south / 2, 8),
        material: wetMaterial({ map: yardTexture(), roughness: 0.6, puddles: 0.7, ripples }),
      },
      {
        shape: flat(PIER.halfWidth * 2, -PIER.north, 0, PIER.north / 2, 4),
        material: wetMaterial({ map: deckTexture(), roughness: 0.55, puddles: 0.35, ripples }),
      },
    ];
  }, [light]);
  useEffect(
    () => () => {
      for (const { shape, material } of parts) {
        shape.dispose();
        material.map?.dispose();
        material.dispose();
      }
    },
    [parts],
  );
  return (
    <>
      {parts.map(({ shape, material }, i) => (
        <mesh key={i} geometry={shape} material={material} receiveShadow layers={NO_REFLECTION} />
      ))}
      <GroundMarks />
      {/* Dark waste ground beyond the walls. */}
      <mesh position={[-20, -0.35, 150]} rotation-x={-Math.PI / 2} layers={NO_REFLECTION}>
        <planeGeometry args={[420, 300]} />
        <meshStandardMaterial color="#15181a" roughness={0.9} />
      </mesh>
    </>
  );
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new BoxGeometry(w, h, d).translate(x, y, z);

/** The timber and concrete under and around the pier, in a few plain colours. */
function Structure() {
  const parts = useMemo(() => {
    const deep = -PIER.north;
    const timber: BufferGeometry[] = [box(PIER.halfWidth * 2, 0.35, deep - 0.02, 0, -0.19, PIER.north / 2)];
    for (let z = -2; z > PIER.north; z -= 5) {
      for (const x of [-6.2, 0, 6.2]) timber.push(new CylinderGeometry(0.2, 0.22, 5, 8).translate(x, -2.6, z));
      timber.push(box(14, 0.32, 0.32, 0, -0.5, z));
    }
    const rails: BufferGeometry[] = [];
    const rail = (x1: number, z1: number, x2: number, z2: number) => {
      const length = Math.hypot(x2 - x1, z2 - z1);
      const yaw = Math.atan2(x2 - x1, z2 - z1);
      for (const y of [0.55, 1.05]) {
        rails.push(new BoxGeometry(0.06, 0.06, length).rotateY(yaw).translate((x1 + x2) / 2, y, (z1 + z2) / 2));
      }
      const posts = Math.round(length / 2.4);
      for (let i = 0; i <= posts; i++) {
        rails.push(box(0.08, 1.1, 0.08, x1 + ((x2 - x1) * i) / posts, 0.55, z1 + ((z2 - z1) * i) / posts));
      }
    };
    const { halfWidth: p } = PIER;
    const q = YARD.halfWidth;
    rail(-p, 0, -p, PIER.north);
    rail(p, 0, p, PIER.north);
    rail(-p, PIER.north, p, PIER.north);
    rail(-q, 0, -p, 0);
    rail(p, 0, q, 0);
    const concrete: BufferGeometry[] = [box(1000, 5, 1, 0, -2.52, 0.5)];
    for (const w of WALLS) concrete.push(new BoxGeometry(0.3, 0.85, w.length).rotateY(w.yaw).translate(w.x, 0.42, w.z));
    // Tape posts, and the stand for the work light.
    const metal: BufferGeometry[] = [];
    for (const [x, z] of TAPE_POSTS) {
      metal.push(new CylinderGeometry(0.025, 0.025, 1.1, 8).translate(x, 0.55, z), new CylinderGeometry(0.16, 0.18, 0.05, 14).translate(x, 0.025, z));
    }
    metal.push(new CylinderGeometry(0.03, 0.03, 1.8, 8).translate(WORK_LIGHT.x, 0.9, WORK_LIGHT.z));
    for (const a of [0, 2.1, 4.2]) {
      metal.push(new CylinderGeometry(0.018, 0.018, 0.75, 6).rotateX(0.65).rotateY(a).translate(WORK_LIGHT.x + Math.sin(a) * 0.22, 0.3, WORK_LIGHT.z + Math.cos(a) * 0.22));
    }
    metal.push(box(0.5, 0.26, 0.12, WORK_LIGHT.x, 1.9, WORK_LIGHT.z));
    // Posts for the name board.
    for (const x of [-3.2, 3.2]) metal.push(box(0.14, 4.2, 0.14, x, 2.1, -1.6));
    return [
      { shape: mergeGeometries(timber)!, material: weathered('wood', { color: '#40362b' }), shadow: false },
      { shape: mergeGeometries(rails)!, material: weathered('wood', { color: '#7a6750' }), shadow: true },
      { shape: mergeGeometries(concrete)!, material: weathered('concrete', { color: '#6d7072' }), shadow: false },
      { shape: mergeGeometries(metal)!, material: weathered('metal', { color: '#4d5359', metalness: 0.25 }), shadow: true },
    ];
  }, []);
  const fence = useMemo(() => {
    const sheets = WALLS.map((w) => {
      const g = new PlaneGeometry(w.length, 1.5).rotateY(Math.PI / 2 + w.yaw).translate(w.x, 1.6, w.z);
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w.length * 2, uv.getY(i) * 3);
      return g;
    });
    return { shape: mergeGeometries(sheets)!, map: fenceTexture() };
  }, []);
  return (
    <>
      {parts.map((p, i) => (
        <mesh key={i} geometry={p.shape} material={p.material} castShadow={p.shadow} receiveShadow={p.shadow} />
      ))}
      <mesh geometry={fence.shape}>
        <meshStandardMaterial map={fence.map} alphaTest={0.3} side={2} roughness={0.5} metalness={0.4} />
      </mesh>
    </>
  );
}

const { west, east, north, south, gap } = TAPE;
const TAPE_POSTS = [[west, south], [gap[0], south], [gap[1], south], [east, south], [east, north], [west, north]] as const;

function PoliceTape() {
  const [shape, map] = useMemo(() => {
    const runs = [[0, 1], [2, 3], [3, 4], [5, 0]] as const;
    const strips = runs.map(([a, b]) => {
      const [ax, az] = TAPE_POSTS[a]!;
      const [bx, bz] = TAPE_POSTS[b]!;
      const length = Math.hypot(bx - ax, bz - az);
      const g = new PlaneGeometry(length, 0.09, 12, 1);
      const p = g.getAttribute('position');
      const uv = g.getAttribute('uv');
      for (let i = 0; i < p.count; i++) {
        const t = p.getX(i) / length;
        // A little slack in the middle.
        p.setY(i, p.getY(i) - 0.012 * length * (1 - 4 * t * t));
        uv.setX(i, uv.getX(i) * length * 3);
      }
      return g.rotateY(-Math.atan2(bz - az, bx - ax)).translate((ax + bx) / 2, 1.02, (az + bz) / 2);
    });
    return [mergeGeometries(strips)!, tapeTexture()];
  }, []);
  return (
    <mesh geometry={shape}>
      <meshStandardMaterial map={map} side={2} roughness={0.4} />
    </mesh>
  );
}

function NameBoard() {
  const map = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 192;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#23323c';
    ctx.fillRect(0, 0, 1024, 192);
    ctx.strokeStyle = '#a9b0ae';
    ctx.lineWidth = 6;
    ctx.strokeRect(14, 14, 996, 164);
    ctx.fillStyle = '#d5d8d2';
    ctx.font = '700 104px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('JETTY 9', 512, 102);
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, []);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <group position={[0, 3.75, -1.6]}>
      {[0, Math.PI].map((turn) => (
        <mesh key={turn} rotation-y={turn}>
          <planeGeometry args={[6.4, 1.2]} />
          <meshStandardMaterial map={map} roughness={0.6} side={0} />
        </mesh>
      ))}
    </group>
  );
}

/** Warm pools under the street lamps that have no real light of their own. */
function LightPools({ count }: { count: number }) {
  const ref = useRef<InstancedMesh>(null);
  const { shape, material } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,170,84,0.34)');
    g.addColorStop(0.45, 'rgba(255,160,76,0.13)');
    g.addColorStop(1, 'rgba(255,150,70,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    return {
      shape: new PlaneGeometry(15, 15).rotateX(-Math.PI / 2),
      // Pulled further forward than the road is. Otherwise the road hides the far part of each pool.
      material: new MeshBasicMaterial({
        map, blending: AdditiveBlending, transparent: true, depthWrite: false, fog: false,
        polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }),
    };
  }, []);
  useLayoutEffect(() => {
    LAMPS.slice(0, count).forEach((l, i) => {
      ref.current!.setMatrixAt(i, at(l.x - Math.sin(l.yaw) * 1.8, 0.03, l.z - Math.cos(l.yaw) * 1.8));
    });
    ref.current!.instanceMatrix.needsUpdate = true;
    ref.current!.computeBoundingSphere();
  }, [count]);
  useFrame(() => {
    material.opacity = 0.5 * (1 - 0.75 * focus.amount);
  });
  return <instancedMesh key={count} ref={ref} args={[shape, material, count]} layers={NO_REFLECTION} renderOrder={1} />;
}

const LIGHTS: GlowPoint[] = [
  ...LAMPS.map((l) => ({
    at: [l.x - Math.sin(l.yaw) * 1.8, 6.9, l.z - Math.cos(l.yaw) * 1.8] as const,
    size: 3.4,
    colour: '#ffb15c',
  })),
  ...POLICE_CARS.flatMap((c) =>
    ([-1, 1] as const).map((s) => ({
      at: [c.x + Math.cos(c.yaw) * 0.45 * s, 1.56, c.z - Math.sin(c.yaw) * 0.45 * s] as const,
      size: 3,
      colour: '#2a62ff',
      pulse: s,
    })),
  ),
  { at: [WORK_LIGHT.x + 0.1, 1.9, WORK_LIGHT.z + 0.14], size: 1.8, colour: '#dfe9ff' },
  ...CRANES.flatMap((c) => ([[73.6, 13.6], [52.8, 3.2]] as const).map(([y, out]) => ({ at: [c.x - Math.sin(c.yaw) * out, y, c.z - Math.cos(c.yaw) * out] as const, size: 5, colour: '#ff2a14' }))),
  { at: [BOAT.x + 2.2, WATER_LEVEL + 6.25, BOAT.z], size: 0.9, colour: '#ffe6b0' },
  { at: [HUT.x - 0.6, 2.3, HUT.z + 1.4], size: 1.1, colour: '#ffd9a0' },
];

export function PierView() {
  const light = useSettings((s) => s.lightGraphics);

  return (
    <>
      <DawnSky light={light} />
      <Ground light={light} />
      <Sea />
      <Structure />
      <PoliceTape />
      <NameBoard />
      <Hut />
      <PierDetails />
      <TideStaffs />
      <Dockside />
      <PoliceCars />
      <LightPools count={light ? LAMPS.length : 12} />
      <Glows points={LIGHTS} />
      <Storm light={light} />
      <Reflections light={light} />
      <RigidBody type="fixed" colliders={false}>
        {PIER_BOXES.map((b) => (
          <CuboidCollider
            key={b.id}
            args={[b.size[0] / 2, b.size[1] / 2, b.size[2] / 2]}
            position={b.position as [number, number, number]}
            rotation={b.rotation as [number, number, number]}
          />
        ))}
      </RigidBody>
    </>
  );
}
