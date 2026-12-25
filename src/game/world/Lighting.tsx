'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Color, type DirectionalLight, Fog, type HemisphereLight } from 'three';
import { damp } from '../core/cameraRig';
import { focus } from '../core/focus';
import { useSettings } from '../core/store';

const SKY = new Color('#8d99a6');
const FOCUS_SKY = new Color('#1a232d');
const SUN = 2.2;
const AMBIENT = 1.5;

/** Daylight for the test area, which dims while Focus is held. */
export function Lighting() {
  const scene = useThree((s) => s.scene);
  const shadowSize = useSettings((s) => (s.lightGraphics ? 1024 : 2048));
  const sun = useRef<DirectionalLight>(null);
  const ambient = useRef<HemisphereLight>(null);

  useEffect(() => {
    const sky = SKY.clone();
    scene.background = sky;
    scene.fog = new Fog(SKY.clone(), 25, 95);
    return () => {
      scene.background = null;
      scene.fog = null;
    };
  }, [scene]);

  useFrame((_, dt) => {
    focus.amount = damp(focus.amount, focus.held ? 1 : 0, 9, dt);
    const a = focus.amount;
    sun.current!.intensity = SUN * (1 - 0.9 * a);
    ambient.current!.intensity = AMBIENT * (1 - 0.55 * a);
    if (scene.background instanceof Color) scene.background.lerpColors(SKY, FOCUS_SKY, a);
    scene.fog?.color.lerpColors(SKY, FOCUS_SKY, a);
  });

  return (
    <>
      <hemisphereLight ref={ambient} args={['#cfdcea', '#565049', AMBIENT]} />
      <directionalLight
        // A new size needs a new shadow map, so the light is made again.
        key={shadowSize}
        ref={sun}
        position={[18, 28, 14]}
        intensity={SUN}
        color="#fff0dc"
        castShadow
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-42}
        shadow-camera-right={42}
        shadow-camera-top={42}
        shadow-camera-bottom={-42}
        shadow-camera-far={90}
      />
    </>
  );
}
