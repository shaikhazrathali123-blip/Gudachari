'use client';

import { Canvas, useFrame } from '@react-three/fiber';
import { Suspense, useCallback, useRef, useState } from 'react';
import type { PerspectiveCamera } from 'three';
import type { Character, Clue } from '@/content/schema';
import { useSettings } from '../core/store';
import { PlayerModel, type PlayerModelHandle } from '../player/PlayerModel';
import { RealPerson } from '../player/RealPerson';
import { ASSETS } from '../world/assets';

/** Photographs for the evidence board, taken once from the same models that stand in the world. */

export type Subject = { key: string; clue: Clue; person?: never } | { key: string; person: Character; clue?: never };

/** Kept until the page closes, so the board opens at once the next time. */
const taken = new Map<string, string>();

const WIDTH = 360;
const HEIGHT = 240;
/** Steps for a person to relax from the pose they were modelled in. Fixed, so each picture is always the same. */
const RELAX = 12;
const STEP = 1 / 30;

/** Pictures by subject key, and the hidden booth that takes the missing ones. */
export function useCasePhotos(subjects: Subject[]) {
  const [, setCount] = useState(0);
  const language = useSettings((s) => s.language);
  // A written statement looks different in each language.
  const inLanguage = (key: string) => `${key} ${language}`;
  const next = subjects.map((s) => (s.clue?.kind === 'statement' ? { ...s, key: inLanguage(s.key) } : s)).find((s) => !taken.has(s.key));
  const save = useCallback((key: string, picture: string) => {
    taken.set(key, picture);
    setCount((n) => n + 1);
  }, []);
  const booth = next && (
    <div className="photo-booth" style={{ width: WIDTH, height: HEIGHT }} aria-hidden>
      <Canvas dpr={1} camera={{ fov: 35, position: [0, 0, 3], near: 0.1, far: 10 }} gl={{ preserveDrawingBuffer: true }}>
        <color attach="background" args={['#565b5e']} />
        <hemisphereLight args={['#e8edf2', '#3c3a38', 1.3]} />
        <directionalLight position={[0.6, 1.2, 3]} intensity={2.6} color="#fffaf0" />
        <Suspense fallback={null}>
          <Sitting key={next.key} subject={next} onTaken={save} />
        </Suspense>
      </Canvas>
    </div>
  );
  return { photo: (key: string) => taken.get(inLanguage(key)) ?? taken.get(key), booth };
}

function Sitting({ subject, onTaken }: { subject: Subject; onTaken: (key: string, picture: string) => void }) {
  const body = useRef<PlayerModelHandle>(null);
  const done = useRef(false);
  const { clue, person } = subject;

  // A priority above zero means this draws the picture itself, just before saving it.
  useFrame(({ gl, scene, camera }) => {
    if (done.current) return;
    done.current = true;
    for (let i = 0; i < RELAX; i++) body.current?.animate(0, false, STEP);
    (camera as PerspectiveCamera).position.set(0, 0, person ? 0.78 : 3);
    camera.updateMatrixWorld();
    gl.render(scene, camera);
    onTaken(subject.key, gl.domElement.toDataURL('image/jpeg', 0.88));
  }, 1);

  if (clue) {
    const { Model, size } = ASSETS[clue.model]!;
    return (
      <group rotation={[-0.12, -0.22, 0.04]} scale={1.5 / size}>
        <Model />
      </group>
    );
  }
  return (
    <group position={[0, -1.58, 0]} rotation={[0, Math.PI, 0]}>
      {person.model ? <RealPerson ref={body} who={person.model} /> : <PlayerModel ref={body} look={person} />}
    </group>
  );
}
