'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { focus } from '../core/focus';
import { HASH } from './noise';
import { NO_REFLECTION } from './Reflections';
import { PIER, WATER_LEVEL } from './pier9';

const BOX = 18;
const HEIGHT = 12;

const RAIN_VERTEX = /* glsl */ `
  attribute vec4 seed;
  uniform float uTime;
  uniform vec3 uEye;
  varying float vFade;
  const vec3 BOX = vec3(${BOX}.0, ${HEIGHT}.0, ${BOX}.0);
  void main() {
    // Every drop falls inside a box that follows the camera, wrapping round at the edges.
    vec3 velocity = vec3(-2.2, -11.5 - seed.w * 3.0, 1.1);
    vec3 p = seed.xyz * BOX + velocity * uTime;
    p = mod(p - uEye + BOX * 0.5, BOX) - BOX * 0.5 + uEye;
    // The second point of each line sits higher up the path of the drop.
    p -= velocity * position.y * 0.032;
    vec4 view = viewMatrix * vec4(p, 1.0);
    float d = -view.z;
    vFade = smoothstep(0.4, 1.6, d) * (1.0 - smoothstep(6.0, 9.0, d)) * (p.y > ${WATER_LEVEL.toFixed(1)} ? 1.0 : 0.0) * (1.0 - position.y * 0.7);
    gl_Position = projectionMatrix * view;
  }
`;
const RAIN_FRAGMENT = /* glsl */ `
  uniform float uDim;
  varying float vFade;
  void main() {
    gl_FragColor = vec4(vec3(0.62, 0.7, 0.8), vFade * 0.3 * uDim);
    #include <colorspace_fragment>
  }
`;

const SPLASH_VERTEX = /* glsl */ `
  attribute vec3 seed;
  uniform float uTime;
  uniform vec3 uEye;
  varying vec2 vAt;
  varying float vAge;
  ${HASH}
  void main() {
    float t = uTime * 2.6 + seed.z * 9.0;
    vAge = fract(t);
    float turn = floor(t);
    vec2 cell = vec2(hash21(seed.xy * 91.0 + turn), hash21(seed.yx * 57.0 + turn * 1.7));
    vec2 ground = (mod(cell * 20.0 - uEye.xz, 20.0) - 10.0) + uEye.xz;
    bool water = ground.y < 0.0 && abs(ground.x) > ${PIER.halfWidth}.0;
    float size = 0.02 + vAge * 0.075;
    vAt = position.xy;
    gl_Position = projectionMatrix * viewMatrix * vec4(ground.x + position.x * size, water ? ${(WATER_LEVEL + 0.12).toFixed(2)} : 0.025, ground.y + position.y * size, 1.0);
  }
`;
const SPLASH_FRAGMENT = /* glsl */ `
  uniform float uDim;
  varying vec2 vAt;
  varying float vAge;
  void main() {
    float r = length(vAt);
    float ring = smoothstep(0.22, 0.0, abs(r - 0.75));
    gl_FragColor = vec4(vec3(0.65, 0.72, 0.8), ring * (1.0 - vAge) * 0.4 * uDim);
    #include <colorspace_fragment>
  }
`;

/** Falling rain and splashes around the camera. Two draw calls, all movement worked out by the graphics card. */
export function Storm({ light }: { light: boolean }) {
  const { rain, splashes, rainMaterial, splashMaterial, uniforms } = useMemo(() => {
    const uniforms = { uTime: { value: 0 }, uEye: { value: new Vector3() }, uDim: { value: 1 } };
    let s = 11;
    const random = () => (s = (s * 16807) % 2147483647) / 2147483647;

    const drops = light ? 1800 : 5000;
    const position = new Float32Array(drops * 6);
    const seed = new Float32Array(drops * 8);
    for (let i = 0; i < drops; i++) {
      position[i * 6 + 4] = 1;
      for (let k = 0; k < 4; k++) seed[i * 8 + k] = seed[i * 8 + 4 + k] = random();
    }
    const rain = new BufferGeometry();
    rain.setAttribute('position', new BufferAttribute(position, 3));
    rain.setAttribute('seed', new BufferAttribute(seed, 4));

    const quad = new PlaneGeometry(2, 2);
    const splashes = new InstancedBufferGeometry();
    splashes.index = quad.index;
    splashes.setAttribute('position', quad.getAttribute('position'));
    splashes.instanceCount = light ? 260 : 900;
    splashes.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(splashes.instanceCount * 3).map(random), 3));

    const base = { uniforms, transparent: true, depthWrite: false, side: 2 as const };
    return {
      uniforms,
      rain,
      splashes,
      rainMaterial: new ShaderMaterial({ ...base, vertexShader: RAIN_VERTEX, fragmentShader: RAIN_FRAGMENT }),
      splashMaterial: new ShaderMaterial({ ...base, vertexShader: SPLASH_VERTEX, fragmentShader: SPLASH_FRAGMENT, blending: AdditiveBlending }),
    };
  }, [light]);

  useFrame(({ camera }, dt) => {
    // Kept small, because large numbers lose detail on phone graphics chips.
    uniforms.uTime.value = (uniforms.uTime.value + dt) % 3600;
    uniforms.uEye.value.copy(camera.position);
    uniforms.uDim.value = 1 - 0.6 * focus.amount;
  });

  return (
    <>
      <lineSegments geometry={rain} material={rainMaterial} frustumCulled={false} layers={NO_REFLECTION} renderOrder={3} />
      <mesh geometry={splashes} material={splashMaterial} frustumCulled={false} layers={NO_REFLECTION} renderOrder={2} />
    </>
  );
}
