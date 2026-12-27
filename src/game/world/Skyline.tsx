'use client';

import { useEffect, useMemo } from 'react';
import { BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial } from 'three';
import { DAWN_GLSL, dawn } from './dawn';
import { GLOW_LAYER, glowTime } from './Glows';
import { NOISE, getNoise } from './noise';
import { WATER_LEVEL } from './pier9';
import { Headland } from './Headland';
import { ART, BEACON, RED_LAMPS, skylineTexture } from './skylineArt';

/**
 * How the far city is drawn: two rings of cards 420 m away, inside the 700 m that DawnSky lets the camera see.
 * They move along with the camera, the near ring a little less, so they look kilometres away and still shift
 * against each other. Fog is off. The shader mixes in the colour of the sky behind instead, so the city melts
 * into the dawn. Like the sky, they are pushed to the furthest depth, so everything else is in front.
 */
const RADIUS = 420;
/** Metres for each pixel of the picture. */
const SCALE = (RADIUS * Math.PI) / ART.width;
/** Lowest pixels of a strip. They are stretched downwards to hide the gap below the horizon. */
const SKIRT = 3;
/** Empty pixels left out at the top of a strip, so the strip above never shows as a thin line. */
const TRIM = 20;
const RINGS = [
  { strips: [0, 2], follow: 0.975, haze: 0.8 },
  { strips: [1, 3], follow: 0.88, haze: 0.5 },
] as const;

const VERTEX = /* glsl */ `
  attribute vec2 layer;
  attribute vec4 lamp;
  varying vec2 vUv;
  varying vec3 vDir;
  varying float vHaze;
  varying vec4 vLamp;
  void main() {
    vec3 at = position;
    at.xz += cameraPosition.xz * layer.x;
    vUv = uv;
    vDir = at - cameraPosition;
    vHaze = layer.y;
    vLamp = lamp;
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
    gl_Position.z = gl_Position.w * 0.9999;
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vDir;
  varying float vHaze;
  varying vec4 vLamp;
  uniform sampler2D tArt;
  uniform float uTime;
  uniform float uDim;
  ${NOISE}
  ${DAWN_GLSL}
  void main() {
    vec4 art = texture2D(tArt, vUv);
    if (vLamp.w > 0.0) {
      // Round lamps that swell slowly. No flashing: it could harm people with photosensitive epilepsy.
      float r = length(vUv - 0.5) * 2.0;
      float beat = pow(0.5 + 0.5 * cos(uTime * vLamp.w), vLamp.w < 0.8 ? 9.0 : 2.0);
      float shine = pow(max(0.0, 1.0 - r), 3.0) + smoothstep(0.14, 0.0, r);
      gl_FragColor = vec4(vLamp.rgb * uDim, shine * (0.12 + 0.88 * beat));
    } else {
      if (art.a < 0.01) discard;
      vec3 d = normalize(vDir);
      float up = max(0.0, d.y);
      float east = dawnSide(normalize(d.xz));
      vec3 sky = dawnSky(up, east);
      // Mist lies thickest over the water.
      float mist = clamp(vHaze + 0.38 * exp(-up * 34.0) + (fbm(d.xz * 9.0 + uTime * 0.01) - 0.5) * 0.3 * exp(-up * 14.0), 0.0, 0.95);
      vec3 wall = vec3(0.034, 0.046, 0.060) * (0.3 + art.r * 1.5);
      vec3 c = mix(wall, sky, mist);
      float twinkle = 0.75 + 0.5 * fbm(vUv * vec2(900.0, 220.0) + uTime * 0.35);
      c += (vec3(1.0, 0.52, 0.2) * art.g + vec3(0.55, 0.76, 1.0) * art.b) * twinkle * (1.05 - vHaze * 0.62);
      gl_FragColor = vec4(c * uDim, art.a);
    }
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function skylineShape(): BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const layer: number[] = [];
  const lamp: number[] = [];
  const index: number[] = [];
  const spot = (deg: number, up: number, across = 0): [number, number, number] => {
    const a = (deg * Math.PI) / 180;
    return [Math.sin(a) * RADIUS + Math.cos(a) * across, WATER_LEVEL + up, -Math.cos(a) * RADIUS + Math.sin(a) * across];
  };
  const steps = 32;
  for (const { strips, follow, haze } of RINGS) {
    strips.forEach((strip, half) => {
      const start = position.length / 3;
      const foot = 1 - ((strip + 1) * ART.strip - SKIRT) / ART.height;
      const head = 1 - (strip * ART.strip + TRIM) / ART.height;
      for (let i = 0; i <= steps; i++) {
        const u = 0.5 / ART.width + (i / steps) * (1 - 1 / ART.width);
        for (const [up, v] of [[-14, foot], [SKIRT * SCALE, foot], [(ART.strip - TRIM) * SCALE, head]] as const) {
          position.push(...spot(-90 + half * 180 + (i / steps) * 180, up));
          uv.push(u, v);
          layer.push(follow, haze);
          lamp.push(0, 0, 0, 0);
        }
        if (i === 0) continue;
        const s = start + i * 3;
        for (const k of [0, 1]) index.push(s - 3 + k, s + k, s + 1 + k, s - 3 + k, s + 1 + k, s - 2 + k);
      }
    });
  }
  const shine = (deg: number, up: number, size: number, colour: readonly [number, number, number], beat: number, ring: 0 | 1) => {
    const start = position.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      position.push(...spot(deg, (up + 14) * SCALE + y * size, x * size));
      uv.push(x * 0.5 + 0.5, y * 0.5 + 0.5);
      layer.push(RINGS[ring].follow, 0);
      lamp.push(...colour, beat);
    }
    index.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  // The lighthouse turns once in nine seconds.
  shine(BEACON.deg, BEACON.up - 3, 19, [1.5, 1.25, 0.85], 0.7, 1);
  RED_LAMPS.forEach(([deg, up], i) => shine(deg, up, 3.4, [1.1, 0.1, 0.05], 1.5 + i * 0.13, deg > 50 && deg < 95 ? 1 : 0));
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('layer', new Float32BufferAttribute(layer, 2));
  g.setAttribute('lamp', new Float32BufferAttribute(lamp, 4));
  g.setIndex(index);
  return g;
}

export function makeSkyline() {
  const map = skylineTexture();
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { tArt: { value: map }, tNoise: getNoise(), uTime: glowTime, uDim: dawn.uDim },
    transparent: true,
    depthWrite: false,
    side: 2,
  });
  const mesh = new Mesh(skylineShape(), material);
  mesh.frustumCulled = false;
  // Before all other see-through things.
  mesh.renderOrder = -5;
  // Like the sky, it also shows in reflections when graphics are light.
  mesh.layers.enable(GLOW_LAYER);
  return {
    mesh,
    dispose: () => {
      mesh.geometry.dispose();
      material.dispose();
      map.dispose();
    },
  };
}

/** The city, ships and shores round the horizon, and the hill. Two draw calls. */
export function Skyline() {
  const made = useMemo(makeSkyline, []);
  useEffect(() => () => made.dispose(), [made]);
  return (
    <>
      <primitive object={made.mesh} dispose={null} />
      <Headland />
    </>
  );
}
