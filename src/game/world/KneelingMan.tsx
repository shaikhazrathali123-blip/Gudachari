'use client';

import { useFrame } from '@react-three/fiber';
import { Suspense, useRef } from 'react';
import type { Group } from 'three';
import { night } from '../core/night';
import { type StillPose, StillPerson } from '../player/RealPerson';
import { Page } from './pierClues';

/** On his knees, sitting back a little, with his hands on his thighs and his head bowed. Nothing graphic: he looks asleep. */
export const KNEELING: StillPose = {
  hips: 0.44,
  eyesShut: true,
  joints: {
    pelvis: [-0.06],
    thigh_l: [0.52, 0.1, 0.1],
    thigh_r: [0.52, -0.1, -0.1],
    calf_l: [-2.06],
    calf_r: [-2.06],
    foot_l: [-1.1],
    foot_r: [-1.1],
    spine_01: [-0.05],
    spine_02: [-0.07],
    spine_03: [-0.08],
    neck_01: [-0.16],
    head: [-0.2],
    upperarm_l: [0.32, 0, 0.02],
    upperarm_r: [0.32, 0, -0.02],
    lowerarm_l: [0.62],
    lowerarm_r: [0.62],
  },
};

/** Kiran Murthy, as he was left: facing the sea, with a page over his eyes. */
export function KneelingMan() {
  const body = useRef<Group>(null);
  // While Riya rebuilds the night, a ghost is in his place.
  useFrame(() => void (body.current!.visible = !night.on));
  return (
    <group ref={body}>
      <Suspense fallback={null}>
        <StillPerson who="ilan" pose={KNEELING}>
          <group position={[0, -0.03, -0.045]} rotation-y={Math.PI}>
            <Page bend={0.1} />
          </group>
        </StillPerson>
      </Suspense>
    </group>
  );
}
