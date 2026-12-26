'use client';

import { useThree } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, type Camera, Color, type Points, type Scene, ShaderMaterial, type WebGLRenderer } from 'three';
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
  varying float vDetail;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    float wave = pulse == 0.0 ? 1.0 : pow(max(0.0, sin(uTime / ${PULSE_SECONDS} * 6.28318) * pulse), 0.6);
    // Haze in the rain takes the light away with distance.
    vTint = tint * wave * exp(-length(view.xyz) * 0.007);
    gl_Position = projectionMatrix * view;
    gl_PointSize = min(420.0, size * uScale / max(0.1, -view.z));
    vDetail = smoothstep(24.0, 80.0, gl_PointSize);
  }
`;
const LOOK = {
  halo: 0.42,
  core: 0.95,
  /** A long flat streak, as a camera lens makes. */
  streak: 0.28,
  /** Four short slanted rays. */
  rays: 0.12,
  ring: 0.01,
  /** Extra strength when CinematicCamera draws. Light is then added before the tone curve, which makes soft halos fainter. */
  cinematic: 2.1,
  /** Size in reflections. Wet ground spreads lights out. */
  mirrored: 1.4,
};

const FRAGMENT = /* glsl */ `
  uniform float uDim;
  varying vec3 vTint;
  varying float vDetail;
  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float r = length(p);
    float inside = max(0.0, 1.0 - r);
    float glow = inside * inside * inside * ${LOOK.halo.toFixed(3)} + (1.0 - smoothstep(0.0, 0.15, r)) * ${LOOK.core.toFixed(3)};
    // Small glows are only a few pixels wide, too few for thin lines.
    float lines = exp(-abs(p.y) * 42.0 - abs(p.x) * 3.2) * ${LOOK.streak.toFixed(3)};
    lines += (exp(-abs(p.x - p.y) * 34.0) + exp(-abs(p.x + p.y) * 34.0)) * exp(-r * 4.5) * ${LOOK.rays.toFixed(3)};
    float ring = (r - 0.62) * 14.0;
    lines += exp(-ring * ring) * ${LOOK.ring.toFixed(3)};
    glow += lines * vDetail * min(1.0, inside * 3.0);
    gl_FragColor = vec4(vTint * glow * uDim, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Soft halos around lights, all in one draw call. */
export function Glows({ points }: { points: readonly GlowPoint[] }) {
  const ref = useRef<Points>(null);
  const camera = useThree((s) => s.camera);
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
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => ref.current!.layers.enable(GLOW_LAYER), []);
  // Runs before each picture, because reflections are smaller than the screen and need smaller points.
  const prepare = useCallback(
    (gl: WebGLRenderer, _: Scene, eye: Camera) => {
      const target = gl.getRenderTarget();
      const main = eye === camera;
      const height = target ? target.height : gl.domElement.height;
      const { uScale, uDim } = material.uniforms;
      uScale!.value = (height / 2) * eye.projectionMatrix.elements[5]! * (main ? 1 : LOOK.mirrored);
      uDim!.value = (1 - 0.75 * focus.amount) * (main && target ? LOOK.cinematic : 1);
    },
    [material, camera],
  );
  return (
    <points ref={ref} material={material} frustumCulled={false} onBeforeRender={prepare}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.position, 3]} />
        <bufferAttribute attach="attributes-size" args={[data.size, 1]} />
        <bufferAttribute attach="attributes-tint" args={[data.tint, 3]} />
        <bufferAttribute attach="attributes-pulse" args={[data.pulse, 1]} />
      </bufferGeometry>
    </points>
  );
}
