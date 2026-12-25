'use client';

import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useEffect, useMemo } from 'react';
import { session } from '../core/session';
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { BOXES, type BoxKind, HALF_EXTENT, SIGNS, type SignSpec } from './testArea';

const COLOURS: Record<Exclude<BoxKind, 'ground' | 'solid' | 'barrier'>, string> = {
  wall: '#7d848c',
  ramp: '#a39a86',
  stair: '#8f979f',
  platform: '#6c747c',
  crate: '#9a7347',
};

/** One-metre grid, so distances and speed are easy to judge. */
function useGridTexture() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#5b6168';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#6f767e';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 5; i++) {
      const p = (i * 256) / 5;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 256);
      ctx.moveTo(0, p);
      ctx.lineTo(256, p);
      ctx.stroke();
    }
    ctx.strokeStyle = '#878f98';
    ctx.lineWidth = 5;
    ctx.strokeRect(0, 0, 256, 256);
    const t = new CanvasTexture(canvas);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set((HALF_EXTENT * 2) / 5, (HALF_EXTENT * 2) / 5);
    t.anisotropy = 8;
    t.colorSpace = SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

function Sign({ text, position }: SignSpec) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#14181d';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#f0c35a';
    ctx.font = '600 58px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 68);
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    return t;
  }, [text]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={position as [number, number, number]}>
      <planeGeometry args={[2, 0.5]} />
      <meshStandardMaterial map={texture} roughness={1} />
    </mesh>
  );
}

export function TestAreaView() {
  const grid = useGridTexture();
  return (
    <>
      {BOXES.map((b) => {
        const [w, h, d] = b.size;
        const crate = b.kind === 'crate';
        return (
          <RigidBody
            key={b.id}
            ref={
              crate
                ? (body) => {
                    if (body) session.crates.set(b.id, body);
                    else session.crates.delete(b.id);
                  }
                : undefined
            }
            type={crate ? 'dynamic' : 'fixed'}
            colliders={false}
            position={b.position as [number, number, number]}
            rotation={b.rotation as [number, number, number]}
          >
            <CuboidCollider args={[w / 2, h / 2, d / 2]} density={80} />
            <mesh castShadow={b.kind !== 'ground'} receiveShadow>
              <boxGeometry args={[w, h, d]} />
              {b.kind === 'ground' ? (
                <meshStandardMaterial map={grid} roughness={0.95} />
              ) : (
                <meshStandardMaterial color={COLOURS[b.kind as keyof typeof COLOURS]} roughness={0.85} />
              )}
            </mesh>
          </RigidBody>
        );
      })}
      {SIGNS.map((s) => (
        <Sign key={s.text} {...s} />
      ))}
    </>
  );
}
