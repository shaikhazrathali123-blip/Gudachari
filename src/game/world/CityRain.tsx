'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, type LineSegments, type Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { focus } from '../core/focus';
import { PIER_DECK, TUNNEL } from './city';
import { GROUND_GLSL } from './cityMeshes';
import { HASH } from './noise';
import { WATER_LEVEL } from './pier9';
import { weather } from './weather';

/** Where a drop lands: street, hill, sea or the open cut of a ramp. Everything below that is dry, so tunnels are too. */
const LANDING = /* glsl */ `
  ${GROUND_GLSL}
  float landing(vec2 p) {
    if (p.y < 0.0) return p.y > ${PIER_DECK.z0.toFixed(1)} && abs(p.x) < ${PIER_DECK.x1.toFixed(1)} ? 0.0 : ${WATER_LEVEL.toFixed(1)};
    return inCut(p) ? -${TUNNEL.depth.toFixed(1)} : hillAt(p);
  }
`;

const RAIN_VERTEX = /* glsl */ `
  attribute vec4 seed;
  uniform float uTime;
  uniform vec3 uEye;
  varying float vFade;
  ${LANDING}
  const vec3 BOX = vec3(18.0, 12.0, 18.0);
  void main() {
    // Every drop falls inside a box that follows the camera, wrapping round at the edges.
    vec3 velocity = vec3(-2.2, -11.5 - seed.w * 3.0, 1.1);
    vec3 p = seed.xyz * BOX + velocity * uTime;
    p = mod(p - uEye + BOX * 0.5, BOX) - BOX * 0.5 + uEye;
    // The second point of each line sits higher up the path of the drop.
    p -= velocity * position.y * 0.032;
    vec4 view = viewMatrix * vec4(p, 1.0);
    float d = -view.z;
    vFade = smoothstep(0.4, 1.6, d) * (1.0 - smoothstep(6.0, 9.0, d)) * step(landing(p.xz), p.y) * (1.0 - position.y * 0.7);
    gl_Position = projectionMatrix * view;
  }
`;
const RAIN_FRAGMENT = /* glsl */ `
  uniform float uDim;
  varying float vFade;
  void main() {
    gl_FragColor = vec4(vec3(0.62, 0.7, 0.8), vFade * 0.12 * uDim);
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
  ${LANDING}
  void main() {
    float t = uTime * 2.6 + seed.z * 9.0;
    vAge = fract(t);
    float turn = floor(t);
    vec2 cell = vec2(hash21(seed.xy * 91.0 + turn), hash21(seed.yx * 57.0 + turn * 1.7));
    vec2 ground = (mod(cell * 20.0 - uEye.xz, 20.0) - 10.0) + uEye.xz;
    // No splashes on the ramps, which slope too steeply for them.
    float size = inCut(ground) ? 0.0 : 0.02 + vAge * 0.075;
    vAt = position.xy;
    gl_Position = projectionMatrix * viewMatrix * vec4(ground.x + position.x * size, landing(ground) + 0.03, ground.y + position.y * size, 1.0);
  }
`;
const SPLASH_FRAGMENT = /* glsl */ `
  uniform float uDim;
  varying vec2 vAt;
  varying float vAge;
  void main() {
    float r = length(vAt);
    float ring = 1.0 - smoothstep(0.0, 0.22, abs(r - 0.75));
    gl_FragColor = vec4(vec3(0.65, 0.72, 0.8), ring * (1.0 - vAge) * 0.24 * uDim);
    #include <colorspace_fragment>
  }
`;

/**
 * Rain and splashes round the camera, like Storm at Pier 9. It has its own shaders because the city has a hill,
 * tunnels and dry spells. Two draw calls, and none when it is dry.
 */
export function CityRain({ light }: { light: boolean }) {
  const lines = useRef<LineSegments>(null);
  const rings = useRef<Mesh>(null);
  const parts = useMemo(() => {
    const uniforms = { uTime: { value: 0 }, uEye: { value: new Vector3() }, uDim: { value: 1 } };
    let s = 11;
    const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const drops = light ? 600 : 1200;
    const position = new Float32Array(drops * 6);
    const seed = new Float32Array(drops * 8);
    for (let i = 0; i < drops; i++) {
      position[i * 6 + 4] = 1;
      for (let k = 0; k < 4; k++) seed[i * 8 + k] = seed[i * 8 + 4 + k] = random();
    }
    const rain = new BufferGeometry();
    rain.setAttribute('position', new BufferAttribute(position, 3));
    rain.setAttribute('seed', new BufferAttribute(seed, 4));

    const most = light ? 120 : 320;
    const quad = new PlaneGeometry(2, 2);
    const splashes = new InstancedBufferGeometry();
    splashes.index = quad.index;
    splashes.setAttribute('position', quad.getAttribute('position'));
    splashes.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(most * 3).map(random), 3));
    splashes.instanceCount = most;

    const base = { uniforms, transparent: true, depthWrite: false, side: 2 as const };
    const rainMaterial = new ShaderMaterial({ ...base, vertexShader: RAIN_VERTEX, fragmentShader: RAIN_FRAGMENT });
    const splashMaterial = new ShaderMaterial({ ...base, vertexShader: SPLASH_VERTEX, fragmentShader: SPLASH_FRAGMENT, blending: AdditiveBlending });
    return { uniforms, drops, most, rain, splashes, rainMaterial, splashMaterial };
  }, [light]);
  useEffect(
    () => () => {
      for (const p of [parts.rain, parts.splashes, parts.rainMaterial, parts.splashMaterial]) p.dispose();
    },
    [parts],
  );

  useFrame(({ camera }, dt) => {
    const { uniforms, rain, splashes, drops, most } = parts;
    // Kept small, because large numbers lose detail on phone graphics chips.
    uniforms.uTime.value = (uniforms.uTime.value + dt) % 3600;
    uniforms.uEye.value.copy(camera.position);
    uniforms.uDim.value = 1 - 0.6 * focus.amount;
    // Lighter rain has fewer drops.
    const amount = weather.rain;
    lines.current!.visible = rings.current!.visible = amount > 0.01;
    rain.setDrawRange(0, Math.ceil(drops * amount) * 2);
    splashes.instanceCount = Math.ceil(most * amount);
  });

  return (
    <>
      <lineSegments ref={lines} geometry={parts.rain} material={parts.rainMaterial} frustumCulled={false} renderOrder={3} dispose={null} />
      <mesh ref={rings} geometry={parts.splashes} material={parts.splashMaterial} frustumCulled={false} renderOrder={2} dispose={null} />
    </>
  );
}
