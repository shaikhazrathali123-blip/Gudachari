'use client';

import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { Group } from 'three';
import { CityLife } from '../ai/CityLife';
import { readout } from '../core/readout';
import { session } from '../core/session';
import { isLive, useSettings } from '../core/store';
import { CITY_BOXES, TERRAIN } from './city';
import { CityLighting } from './CityLighting';
import { addBox, districtLoader, noticeColliders, removeAll } from './cityLoader';
import { createCityMeshes } from './cityMeshes';
import { CityRain } from './CityRain';
import { Streamer } from './streaming';
import { driftWeather, resetWeather, weather } from './weather';

/** Time for loading in each frame. */
const BUDGET_MS = 2.5;

/** Visakhapatnam: ground, tunnels, and districts that load and unload by distance. */
export function CityView() {
  const light = useSettings((s) => s.lightGraphics);
  const { world, rapier } = useRapier();
  const districts = useRef<Group>(null);
  const streamer = useRef<Streamer>(null);
  const meshes = useMemo(createCityMeshes, []);

  useEffect(() => () => meshes.dispose(), [meshes]);
  useEffect(() => resetWeather, []);

  // A layout effect, because it is undone before the physics world is thrown away. An ordinary one comes too late.
  useLayoutEffect(() => {
    const always = CITY_BOXES.map((b) => addBox(world, rapier, b));
    always.push(world.createCollider(rapier.ColliderDesc.trimesh(TERRAIN.vertices, TERRAIN.indices)));
    const group = districts.current!;
    const s = new Streamer(districtLoader(world, rapier, meshes.loader((mesh) => group.add(mesh))));
    streamer.current = s;
    session.settle = (x, z) => {
      s.settle(x, z);
      noticeColliders(world);
      // Otherwise the next frame would still load for the old place.
      readout.x = x;
      readout.z = z;
    };
    return () => {
      session.settle = null;
      streamer.current = null;
      s.dispose();
      removeAll(world, always);
    };
  }, [world, rapier, meshes]);

  // Just before physics (-1), so that new colliders count from its very next step.
  useFrame((_, dt) => {
    streamer.current?.update(readout.x, readout.z, BUDGET_MS);
    if (isLive()) driftWeather(dt);
    meshes.wet(weather.rain);
  }, -1.5);

  return (
    <>
      <CityLighting light={light} />
      <mesh geometry={meshes.ground.shape} material={meshes.ground.material} receiveShadow dispose={null} />
      <mesh geometry={meshes.sea.shape} material={meshes.sea.material} position={meshes.sea.at} scale={meshes.sea.size} dispose={null} />
      {meshes.always.map((m) => (
        <primitive key={m.id} object={m} />
      ))}
      <group ref={districts} />
      <CityRain light={light} />
      <CityLife />
    </>
  );
}
