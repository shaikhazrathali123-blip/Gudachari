'use client';

import { useEffect, useMemo } from 'react';
import { Color, ShaderMaterial } from 'three';
import { DAWN_GLSL, LAMP_LIGHT, dawn } from './dawn';
import { HASH, NOISE, getNoise } from './noise';
import { BOAT, PIER, WATER_LEVEL } from './pier9';
import { NO_REFLECTION } from './Reflections';
import { waveTexture } from './waves';
import { RIPPLE, wet } from './wet';

const LOOK = {
  /** Steepness of the long swell, the middle waves and the small ones. */
  swell: 0.16,
  chop: 0.26,
  small: 0.2,
  /** Rings from raindrops, close to the camera. */
  rain: 0.12,
  deep: new Color(0.006, 0.017, 0.021),
  /** Light that comes through the tops of the waves. */
  crest: new Color(0.016, 0.042, 0.046),
  foam: 0.8,
  /** Length of the light trails under the lamps. */
  trail: 0.1,
};

const PILE_ROWS = Math.ceil((-PIER.north - 2) / 5);
const f = (n: number) => n.toFixed(3);

const VERTEX = /* glsl */ `
  varying vec3 vSea;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vSea = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec3 vSea;
  uniform float uTime;
  uniform float uDim;
  uniform vec3 uDeep;
  uniform vec3 uCrest;
  uniform mat4 uReflect;
  uniform sampler2D tReflect;
  uniform sampler2D tWaves;
  ${HASH}
  ${NOISE}
  ${RIPPLE}
  ${DAWN_GLSL}
  ${LAMP_LIGHT}
  // The mirror picture is made for the ground, which is higher than the sea. Following the ray for 30 m
  // before looking it up puts lamps and boats at that distance in the right place.
  vec3 look(vec3 ray) {
    vec4 at = uReflect * vec4(vSea + ray * 30.0, 1.0);
    vec2 uv = clamp(at.xy / max(at.w, 0.001), 0.002, 0.998);
    return min(texture2D(tReflect, uv).rgb, vec3(6.0));
  }
  // Metres to the nearest thing that stands in the water: a pile, the quay wall or the boat.
  float shoreDistance(vec2 p) {
    float row = -2.0 - 5.0 * clamp(floor((-2.0 - p.y) / 5.0 + 0.5), 0.0, ${f(PILE_ROWS - 1)});
    float ax = abs(p.x);
    float pile = length(vec2(min(ax, abs(ax - 6.2)), p.y - row)) - 0.22;
    float along = clamp((${f(BOAT.x + 5.5)} - p.x) / 11.0, 0.0, 1.0);
    float beam = 1.62 * (1.0 - pow(max(0.0, (along - 0.45) / 0.55), 2.2));
    float hull = max(abs(p.y - ${f(BOAT.z)}) - beam, abs(p.x - ${f(BOAT.x)}) - 5.5);
    return min(min(pile, -p.y), hull);
  }
  void main() {
    vec3 toEye = cameraPosition - vSea;
    float away = length(toEye);
    vec3 v = toEye / away;
    vec2 p = vSea.xz;

    // Three sizes of wave, turned against each other so no pattern shows. Patches of wind make some water rougher.
    const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
    float wind = fbm(p * 0.045 + uTime * vec2(0.03, 0.018));
    float rough = 0.4 + 1.3 * smoothstep(0.34, 0.62, wind);
    vec3 w1 = texture2D(tWaves, p / 43.0 - uTime * vec2(0.011, 0.008)).xyz;
    vec3 w2 = texture2D(tWaves, (TURN * p) / 13.0 - uTime * vec2(0.034, 0.017)).xyz;
    vec3 w3 = texture2D(tWaves, (p * TURN) / 3.7 - uTime * vec2(0.075, 0.052)).xyz;
    vec2 slope = (w1.xy * 2.0 - 1.0) * ${f(LOOK.swell)};
    slope += ((w2.xy * 2.0 - 1.0) * TURN) * ${f(LOOK.chop)} * rough;
    slope += (TURN * (w3.xy * 2.0 - 1.0)) * ${f(LOOK.small)} * rough;
    slope /= 1.0 + away * 0.012;
    if (away < 13.0) slope += ripple(p * 1.7, uTime) * ${f(LOOK.rain)} * (1.0 - away / 13.0);
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));

    float facing = max(0.02, dot(n, v));
    float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
    // Far water is never a perfect mirror, because its waves show their near sides.
    fresnel *= mix(1.0, 0.72, smoothstep(20.0, 200.0, away));

    vec3 ray = reflect(-v, n);
    ray.y = abs(ray.y) + 0.01;
    float trail = 0.02 + ${f(LOOK.trail)} * smoothstep(4.0, 80.0, away);
    vec3 seen = look(ray) * 0.44
      + look(vec3(ray.x, ray.y + trail, ray.z)) * 0.32
      + look(vec3(ray.x, max(0.005, ray.y - trail * 0.6), ray.z)) * 0.24;

    // Rays towards the land meet the quay wall first.
    float wall = ray.z > 0.001 ? 1.0 - smoothstep(1.9, 2.4, ray.y * max(0.0, -p.y) / ray.z) : 0.0;
    seen = mix(seen, vec3(0.022, 0.026, 0.028) * uDim, wall * 0.85);
    // The deck keeps the sky off the water under the pier.
    float under = (1.0 - smoothstep(6.2, 7.6, abs(p.x))) * smoothstep(${f(PIER.north - 1.5)}, ${f(PIER.north + 0.5)}, p.y);
    seen *= 1.0 - 0.75 * under;

    float height = w1.z * 0.55 + w2.z * 0.45;
    vec3 body = mix(uDeep, uCrest, height * height * rough * 0.7) * (1.0 - 0.6 * under) * uDim;
    // Sides of waves that face the dawn are lighter, which keeps the water alive when you look straight down.
    body *= clamp(1.0 - dot(slope, DAWN) * 7.0, 0.35, 2.4);
    vec3 colour = mix(body, seen, fresnel);

    if (away < 90.0) {
      float edge = shoreDistance(p) + sin(uTime * 0.9 + p.x * 0.7 + p.y * 0.5) * 0.06 - (w2.z - 0.5) * 0.25;
      float lace = 0.5 * (fbm(p * 2.3 + slope * 2.0 + uTime * vec2(0.05, -0.03)) + fbm(p * 7.1 - slope * 3.0 - uTime * vec2(0.09, 0.05)));
      float band = 1.0 - smoothstep(0.0, 0.7, edge);
      float foam = band * smoothstep(0.62 - band * 0.2, 0.7 - band * 0.12, lace);
      foam = max(foam, 0.7 * (1.0 - smoothstep(0.0, 0.07, edge)));
      // Thin lines of old foam that drift with the wind.
      foam = max(foam, 0.22 * smoothstep(0.54, 0.62, lace) * smoothstep(0.5, 0.62, wind));
      foam *= 1.0 - smoothstep(40.0, 90.0, away);
      if (foam > 0.01) {
        vec3 lit = (vec3(0.11, 0.14, 0.16) + lampLight(vSea) * 0.12) * (1.0 - 0.5 * under) * uDim;
        colour = mix(colour, lit, foam * ${f(LOOK.foam)});
      }
    }

    // Fades into the sky of the same direction, so the far edge of the sea does not show.
    vec2 h = normalize(-toEye.xz + vec2(0.00001));
    vec3 haze = dawnSky(0.0, dawnSide(h) * 0.6) * uDim;
    colour = mix(colour, haze, smoothstep(12.0, 260.0, away));
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Dark harbour water below the quay and all the way to the horizon. */
export function Sea() {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
          uTime: wet.uTime,
          tReflect: wet.tReflect,
          uReflect: wet.uReflect,
          tNoise: getNoise(),
          tWaves: { value: waveTexture() },
          uDim: dawn.uDim,
          uLamps: dawn.uLamps,
          uFlood: dawn.uFlood,
          uPolice: dawn.uPolice,
          uDeep: { value: LOOK.deep },
          uCrest: { value: LOOK.crest },
        },
      }),
    [],
  );
  useEffect(
    () => () => {
      material.uniforms.tWaves!.value.dispose();
      material.dispose();
    },
    [material],
  );
  return (
    <mesh position={[0, WATER_LEVEL, -400]} rotation-x={-Math.PI / 2} material={material} layers={NO_REFLECTION}>
      <planeGeometry args={[1200, 804]} />
    </mesh>
  );
}
