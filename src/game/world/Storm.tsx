'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { AdditiveBlending, type BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { focus } from '../core/focus';
import { night } from '../core/night';
import { LAMP_HEADS, LAMP_LIGHT, dawn, mist } from './dawn';
import { HASH } from './noise';
import { CONTAINER, CONTAINERS, HUT, PIER, WATER_LEVEL } from './pier9';
import { NO_REFLECTION } from './Reflections';

const LOOK = {
  /** Rain: how solid it is, its own light from the sky, and how much lamps light it. */
  solid: 0.2,
  sky: [0.27, 0.33, 0.39],
  lamps: 0.42,
  splash: 0.12,
  /** Drops at full quality and with light graphics. */
  drops: [2000, 800],
  splashes: [320, 120],
  /** Low mist, drawn by CinematicCamera. */
  mist: 1,
} as const;

const SKY = `vec3(${LOOK.sky.map((n) => n.toFixed(3)).join(', ')})`;
const WATER = WATER_LEVEL.toFixed(2);

const RAIN_VERTEX = /* glsl */ `
  attribute vec4 seed;
  uniform float uTime;
  uniform float uPixel;
  uniform vec3 uEye;
  varying vec2 vAt;
  varying vec4 vLight;
  ${LAMP_LIGHT}
  void main() {
    // Two sheets of rain: thin drops close by, and longer ones further away.
    float far = step(0.62, fract(seed.w * 7.31));
    vec3 box = mix(vec3(16.0, 12.0, 16.0), vec3(46.0, 20.0, 46.0), far);
    // Every drop falls inside a box that follows the camera, wrapping round at the edges.
    vec3 velocity = vec3(-2.2, -11.5 - seed.w * 3.0, 1.1);
    vec3 p = seed.xyz * box + velocity * uTime;
    p = mod(p - uEye + box * 0.5, box) - box * 0.5 + uEye;
    vec4 low = viewMatrix * vec4(p, 1.0);
    vec4 high = viewMatrix * vec4(p - velocity * mix(0.032, 0.06, far), 1.0);
    float d = -low.z;
    float seen = mix(
      smoothstep(0.5, 1.6, d) * (1.0 - smoothstep(5.0, 8.0, d)),
      smoothstep(5.0, 9.0, d) * (1.0 - smoothstep(16.0, 22.0, d)) * 0.8,
      far) * step(${WATER}, p.y);
    if (seen < 0.01) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vAt = vec2(0.0);
      vLight = vec4(0.0);
      return;
    }
    // A thin strip that always faces the camera, never thinner than one pixel. Very close drops are out of focus.
    vec2 along = high.xy / max(0.1, -high.z) - low.xy / max(0.1, d);
    along /= max(length(along), 0.00001);
    float wide = max(mix(0.005, 0.009, far), uPixel * d * 1.3) + (1.0 - smoothstep(0.5, 2.0, d)) * 0.004;
    vec4 view = mix(low, high, position.y);
    view.xy += vec2(-along.y, along.x) * position.x * wide;
    vAt = vec2(position.x * 2.0, position.y);
    vLight = vec4(${SKY} + lampLight(p) * ${LOOK.lamps.toFixed(2)}, seen);
    gl_Position = projectionMatrix * view;
  }
`;
const RAIN_FRAGMENT = /* glsl */ `
  uniform float uDim;
  varying vec2 vAt;
  varying vec4 vLight;
  void main() {
    float shape = (1.0 - vAt.x * vAt.x) * smoothstep(0.0, 0.12, vAt.y) * (1.0 - vAt.y * 0.8);
    gl_FragColor = vec4(vLight.rgb, vLight.a * shape * ${LOOK.solid.toFixed(2)} * uDim);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SPLASH_VERTEX = /* glsl */ `
  attribute vec3 seed;
  uniform float uTime;
  uniform vec3 uEye;
  varying vec3 vAt;
  varying vec3 vLight;
  varying float vAge;
  ${HASH}
  ${LAMP_LIGHT}
  void main() {
    float t = uTime * 2.6 + seed.z * 9.0;
    vAge = fract(t);
    float turn = floor(t);
    vec2 cell = vec2(hash21(seed.xy * 91.0 + turn), hash21(seed.yx * 57.0 + turn * 1.7));
    vec2 ground = (mod(cell * 20.0 - uEye.xz, 20.0) - 10.0) + uEye.xz;
    bool water = ground.y < 0.0 && abs(ground.x) > ${PIER.halfWidth}.0;
    vec3 at = vec3(ground.x, water ? ${(WATER_LEVEL + 0.06).toFixed(2)} : 0.025, ground.y);
    // Each splash is a flat ring, and a few droplets thrown up that face the camera.
    if (position.z < 0.5) {
      float size = (0.02 + vAge * 0.075) * (water ? 1.8 : 1.0);
      at.xz += position.xy * size;
    } else {
      float size = 0.035 + 0.045 * seed.x;
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      at += right * position.x * size + vec3(0.0, (position.y + 1.0) * size, 0.0);
    }
    vAt = position;
    vLight = ${SKY} + lampLight(at) * ${LOOK.lamps.toFixed(2)};
    // Rings on the sea are fainter, because the water moves.
    if (water) vLight *= 0.55;
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }
`;
const SPLASH_FRAGMENT = /* glsl */ `
  uniform float uDim;
  varying vec3 vAt;
  varying vec3 vLight;
  varying float vAge;
  void main() {
    float shape = 0.0;
    if (vAt.z < 0.5) {
      shape = 1.0 - smoothstep(0.0, 0.22, abs(length(vAt.xy) - 0.75));
    } else {
      vec2 p = vec2(vAt.x, vAt.y + 1.0);
      float rise = 4.0 * vAge * (1.0 - vAge);
      shape = 1.0 - smoothstep(0.06, 0.16, length(p - vec2(-0.75 * vAge, 1.0 * rise)));
      shape += 1.0 - smoothstep(0.06, 0.18, length(p - vec2(0.12 * vAge, 1.6 * rise)));
      shape += 1.0 - smoothstep(0.05, 0.14, length(p - vec2(0.8 * vAge, 0.8 * rise)));
      shape *= 1.6;
    }
    gl_FragColor = vec4(vLight * shape * (1.0 - vAge) * ${LOOK.splash.toFixed(2)} * uDim, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const DRIP_VERTEX = /* glsl */ `
  attribute vec4 from;
  attribute float seed;
  uniform float uTime;
  uniform float uPixel;
  varying vec2 vAt;
  varying vec4 vLight;
  ${LAMP_LIGHT}
  void main() {
    // Water gathers at the edge, then lets go and falls.
    float every = 1.7 + 2.4 * seed;
    float time = mod(uTime + seed * 50.0, every) - (every - 1.2);
    float fall = max(0.0, time);
    float grow = smoothstep(1.2 - every, 0.0, time);
    vec3 p = from.xyz - vec3(0.0, 4.9 * fall * fall, 0.0);
    vec4 view = viewMatrix * vec4(p, 1.0);
    float d = -view.z;
    float seen = p.y > from.w ? smoothstep(0.3, 0.8, d) * (1.0 - smoothstep(14.0, 22.0, d)) : 0.0;
    if (seen < 0.01) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vAt = vec2(0.0);
      vLight = vec4(0.0);
      return;
    }
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    p += right * position.x * max(0.009, uPixel * d * 1.4);
    p.y += position.y * (0.02 * grow + 0.09 * min(1.0, fall * 1.6));
    vAt = vec2(position.x * 2.0, position.y);
    vLight = vec4((${SKY} + lampLight(p) * ${LOOK.lamps.toFixed(2)}) * 1.3, seen * grow * 2.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

/** Places where water drips from: roof edges, lamp arms, the name board and containers. The last number is where it lands. */
function dripPlaces(random: () => number): number[] {
  const out: number[] = [];
  const line = (count: number, ax: number, az: number, bx: number, bz: number, y: number, ground = 0) => {
    for (let i = 0; i < count; i++) {
      const t = random();
      out.push(ax + (bx - ax) * t, y, az + (bz - az) * t, ground);
    }
  };
  line(22, HUT.x - 1.48, HUT.z + 1.31, HUT.x + 1.48, HUT.z + 1.31, 2.53);
  line(12, HUT.x - 1.48, HUT.z - 1.4, HUT.x + 1.48, HUT.z - 1.4, 2.38);
  line(14, -3.2, -1.6, 3.2, -1.6, 3.14);
  for (const p of LAMP_HEADS) line(2, p.x - 0.1, p.z - 0.1, p.x + 0.1, p.z + 0.1, 6.92);
  // The edge of the pier, down to the sea.
  for (const side of [-1, 1]) line(26, side * (PIER.halfWidth + 0.02), -1, side * (PIER.halfWidth + 0.02), PIER.north, -0.36, WATER_LEVEL);
  for (const c of CONTAINERS) {
    const covered = CONTAINERS.some((o) => o.x === c.x && o.z === c.z && o.level > c.level);
    if (!c.solid || covered) continue;
    const [sin, cos] = [Math.sin(c.yaw), Math.cos(c.yaw)];
    for (const side of [-1, 1]) {
      const [w, l] = [(CONTAINER.width / 2 + 0.02) * side, CONTAINER.length / 2];
      line(7, c.x + cos * w + sin * l, c.z - sin * w + cos * l, c.x + cos * w - sin * l, c.z - sin * w - cos * l, (c.level + 1) * CONTAINER.height - 0.05);
    }
  }
  return out;
}

function copies(shape: BufferGeometry, count: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.index = shape.index;
  g.setAttribute('position', shape.getAttribute('position'));
  g.instanceCount = count;
  return g;
}

/** Falling rain, splashes round the camera and drips from edges. Three draw calls, all movement worked out by the graphics card. */
export function Storm({ light }: { light: boolean }) {
  const { rain, splashes, drips, rainMaterial, splashMaterial, dripMaterial, uniforms } = useMemo(() => {
    const uniforms = {
      uTime: { value: 0 },
      uEye: { value: new Vector3() },
      uDim: { value: 1 },
      uPixel: { value: 0.001 },
      uLamps: dawn.uLamps,
      uFlood: dawn.uFlood,
      uPolice: dawn.uPolice,
    };
    let s = 11;
    const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const quality = light ? 1 : 0;

    // One strip, 1 wide and 1 high, standing on its lower edge.
    const strip = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const rain = copies(strip, LOOK.drops[quality]);
    rain.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(rain.instanceCount * 4).map(random), 4));

    const ring = new PlaneGeometry(2, 2);
    const crown = new PlaneGeometry(2, 2).translate(0, 0, 1);
    const both = mergeGeometries([ring, crown])!;
    const splashes = copies(both, LOOK.splashes[quality]);
    splashes.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(splashes.instanceCount * 3).map(random), 3));

    const places = dripPlaces(random);
    const drips = copies(strip, places.length / 4);
    drips.setAttribute('from', new InstancedBufferAttribute(new Float32Array(places), 4));
    drips.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(places.length / 4).map(random), 1));

    const base = { uniforms, transparent: true, depthWrite: false, side: 2 as const };
    return {
      uniforms,
      rain,
      splashes,
      drips,
      rainMaterial: new ShaderMaterial({ ...base, vertexShader: RAIN_VERTEX, fragmentShader: RAIN_FRAGMENT }),
      splashMaterial: new ShaderMaterial({ ...base, vertexShader: SPLASH_VERTEX, fragmentShader: SPLASH_FRAGMENT, blending: AdditiveBlending }),
      dripMaterial: new ShaderMaterial({ ...base, vertexShader: DRIP_VERTEX, fragmentShader: RAIN_FRAGMENT }),
    };
  }, [light]);
  useEffect(
    () => () => {
      for (const p of [rain, splashes, drips, rainMaterial, splashMaterial, dripMaterial]) p.dispose();
    },
    [rain, splashes, drips, rainMaterial, splashMaterial, dripMaterial],
  );
  useEffect(() => {
    mist.amount = LOOK.mist;
    return () => {
      mist.amount = 0;
    };
  }, []);

  useFrame(({ gl, camera }, dt) => {
    // Kept small, because large numbers lose detail.
    if (!night.on) uniforms.uTime.value = (uniforms.uTime.value + dt) % 1200;
    uniforms.uEye.value.copy(camera.position);
    uniforms.uDim.value = 1 - 0.6 * focus.amount;
    // Width of one pixel at a distance of one metre.
    uniforms.uPixel.value = 2 / (camera.projectionMatrix.elements[5]! * gl.domElement.height);
  });

  return (
    <>
      <mesh geometry={rain} material={rainMaterial} frustumCulled={false} layers={NO_REFLECTION} renderOrder={13} dispose={null} />
      <mesh geometry={drips} material={dripMaterial} frustumCulled={false} layers={NO_REFLECTION} renderOrder={12} dispose={null} />
      <mesh geometry={splashes} material={splashMaterial} frustumCulled={false} layers={NO_REFLECTION} renderOrder={2} dispose={null} />
    </>
  );
}
