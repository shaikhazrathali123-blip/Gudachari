'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { BufferAttribute, type BufferGeometry, type InstancedMesh, Matrix4 } from 'three';
import { POLICE_CARS } from '../world/pier9';
import { GLOWING, SEE_THROUGH, merge, only, solid, take } from './carModel';
import { carGlass, carPaint, carParts, policeLamps } from './materials';
import { GLASS_ORDER, lightWheel } from './shapes';
import { SPECS } from './specs';

/** The colour under the markings. */
const WHITE = '#d3d7d9';
/** With both cars further from the camera than this, in metres, they are drawn with few triangles. */
const FAR = 30;
const PARTS = ['paint', 'glass', 'rest', 'lamps'] as const;
type Shapes = Record<(typeof PARTS)[number], BufferGeometry>;

/** Where the four wheels go. The good side of each faces outwards. */
const wheelPlaces = () =>
  SPECS.saloon.wheels.map(([x, , z]) => new Matrix4().makeRotationY(x < 0 ? Math.PI : 0).setPosition(x, SPECS.saloon.wheelRadius, z));

/** A whole police car in four shapes: bodywork, glass, everything solid with the wheels, and lamps. */
function build(near: boolean): Shapes {
  const body = near ? 'car' : 'carLight';
  const paint = take(body, only('paint'));
  // The material brings the colour.
  for (const g of paint) g.deleteAttribute('color');
  return {
    paint: merge(paint),
    glass: merge([...take(body, only(...SEE_THROUGH)), ...take('lightbar', only(...SEE_THROUGH))]),
    rest: merge([
      ...take(body, solid),
      ...take('lightbar', solid),
      ...take('police', solid),
      ...wheelPlaces().flatMap((place) => (near ? take('wheel', () => true, place) : [plainWheel(place)])),
    ]),
    lamps: merge([...take(body, only(...GLOWING)), ...take('lightbar', only(...GLOWING))]),
  };
}

/** The wheel of distant cars, in the form that the other parts have: with an index and a fourth number in its colour. */
function plainWheel(place: Matrix4): BufferGeometry {
  const g = lightWheel().applyMatrix4(place);
  const colour = g.getAttribute('color');
  const count = colour.count;
  const colours = new Float32Array(count * 4).fill(1);
  for (let i = 0; i < count; i++) colours.set([colour.getX(i), colour.getY(i), colour.getZ(i)], i * 4);
  g.setAttribute('color', new BufferAttribute(colours, 4));
  g.setIndex(Array.from({ length: count }, (_, i) => i));
  return g;
}

/** The two parked police cars. One draw call for each part, for both cars together, and one more for their shadow. */
export function PoliceCars() {
  const meshes = useRef<(InstancedMesh | null)[]>([]);
  const near = useRef(true);
  const shapes = useMemo(() => ({ near: build(true), far: build(false) }), []);
  const looks = useMemo(() => ({ paint: carPaint({ police: true, color: WHITE }), glass: carGlass(), rest: carParts(), lamps: policeLamps() }), []);

  useEffect(
    () => () => {
      for (const g of [...Object.values(shapes.near), ...Object.values(shapes.far)]) g.dispose();
      for (const m of Object.values(looks)) m.dispose();
    },
    [shapes, looks],
  );
  useLayoutEffect(() => {
    const drawn = meshes.current;
    for (const mesh of drawn) {
      POLICE_CARS.forEach((c, i) => mesh!.setMatrixAt(i, new Matrix4().makeRotationY(c.yaw).setPosition(c.x, 0, c.z)));
      mesh!.instanceMatrix.needsUpdate = true;
      mesh!.computeBoundingSphere();
    }
    return () => drawn.forEach((mesh) => mesh?.dispose());
  }, []);
  useFrame(({ camera }) => {
    const close = POLICE_CARS.some((c) => Math.hypot(camera.position.x - c.x, camera.position.z - c.z) < FAR);
    if (close === near.current) return;
    near.current = close;
    PARTS.forEach((name, i) => (meshes.current[i]!.geometry = (close ? shapes.near : shapes.far)[name]));
  });

  return (
    <>
      {PARTS.map((name, i) => (
        <instancedMesh
          key={name}
          ref={(m) => void (meshes.current[i] = m)}
          args={[shapes.near[name], looks[name], POLICE_CARS.length]}
          renderOrder={name === 'glass' ? GLASS_ORDER : 0}
          castShadow={name === 'paint'}
          dispose={null}
        />
      ))}
    </>
  );
}
