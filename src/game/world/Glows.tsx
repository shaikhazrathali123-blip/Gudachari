'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { AdditiveBlending, Color, type Points, ShaderMaterial } from 'three';
import { focus } from '../core/focus';

/** Things on this layer also show in reflections when graphics are light. */
export const GLOW_LAYER = 2;

export interface GlowPoint {
  at: readonly [number, number, number];
  /** Width in metres. */
  size: number;
  colour: string;
  /** Slow pulse, for police lights. Lights with opposite values take turns. */
  pulse?: 1 | -1;
}

/** Shared by all glows. */
export const glowTime = { value: 0 };
/** One pulse takes this long. Slow on purpose: faster flashing can harm people with photosensitive epilepsy. */
export const PULSE_SECONDS = 1.4;

export function pulseAt(time: number, phase: 1 | -1): number {
  const wave = Math.sin((time / PULSE_SECONDS) * Math.PI * 2) * phase;
  return Math.max(0, wave) ** 0.6;
}

const VERTEX = /* glsl */ `
  attribute float size;
  attribute vec3 tint;
  attribute float pulse;
  uniform float uTime;
  uniform float uScale;
  varying vec3 vTint;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    float wave = pulse == 0.0 ? 1.0 : pow(max(0.0, sin(uTime / ${PULSE_SECONDS} * 6.28318) * pulse), 0.6);
    // Haze in the rain takes the light away with distance.
    vTint = tint * wave * exp(-length(view.xyz) * 0.007);
    gl_Position = projectionMatrix * view;
    gl_PointSize = min(420.0, size * uScale / max(0.1, -view.z));
  }
`;
const FRAGMENT = /* glsl */ `
  uniform float uDim;
  varying vec3 vTint;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float glow = pow(max(0.0, 1.0 - r), 2.6) * 0.55 + smoothstep(0.16, 0.0, r) * 0.9;
    gl_FragColor = vec4(vTint * glow * uDim, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Soft halos around lights, all in one draw call. */
export function Glows({ points }: { points: readonly GlowPoint[] }) {
  const ref = useRef<Points>(null);
  const data = useMemo(() => {
    const c = new Color();
    return {
      position: new Float32Array(points.flatMap((p) => p.at)),
      size: new Float32Array(points.map((p) => p.size)),
      tint: new Float32Array(points.flatMap((p) => c.set(p.colour).toArray())),
      pulse: new Float32Array(points.map((p) => p.pulse ?? 0)),
    };
  }, [points]);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: { uTime: glowTime, uScale: { value: 800 }, uDim: { value: 1 } },
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    [],
  );
  useFrame(({ gl, camera }) => {
    const height = gl.domElement.height;
    material.uniforms.uScale!.value = (height / 2) * camera.projectionMatrix.elements[5]!;
    material.uniforms.uDim!.value = 1 - 0.75 * focus.amount;
    ref.current!.layers.enable(GLOW_LAYER);
  });
  return (
    <points ref={ref} material={material} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.position, 3]} />
        <bufferAttribute attach="attributes-size" args={[data.size, 1]} />
        <bufferAttribute attach="attributes-tint" args={[data.tint, 3]} />
        <bufferAttribute attach="attributes-pulse" args={[data.pulse, 1]} />
      </bufferGeometry>
    </points>
  );
}
