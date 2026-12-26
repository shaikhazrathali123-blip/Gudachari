import { MeshStandardMaterial, type MeshStandardMaterialParameters } from 'three';
import { PULSE_SECONDS, glowTime } from '../world/Glows';
import { HASH, NOISE, getNoise } from '../world/noise';
import { wet } from '../world/wet';
import { GLASS, SKIN } from './shapes';

/** The rain that lies on the cars: 0 is dry, 1 is heavy. */
export const carRain = { value: 1 };

/** Everything is worked out from the place on the car, `vCar` in metres, so the shapes need no pictures. */
const COMMON = /* glsl */ `
  varying vec3 vCar;
  varying vec3 vCarFace;
  uniform float uRain;
  uniform float uTime;
  uniform float uPulse;
  float gDirt = 0.0;
  float gHeight = 0.0;
  ${HASH}
  ${NOISE}
  // Round drops, one in most cells of a grid.
  float drops(vec2 p) {
    float h = hash21(floor(p));
    vec2 d = fract(p) - 0.5 - (vec2(h, fract(h * 57.3)) - 0.5) * 0.4;
    float r = 0.14 + 0.16 * fract(h * 13.7);
    float dome = max(0.0, 1.0 - dot(d, d) / (r * r));
    return dome * r * step(0.3, h);
  }
  // Height of the water in metres: drops everywhere, and runs down the steep parts. Each size fades out
  // before it gets smaller than a pixel, which would only flicker. The grain is how many metres a pixel covers.
  float water(vec2 p, float steep, float grain) {
    float h = 0.0;
    if (grain < 0.0035) h += drops(p * 85.0) / 85.0 * (1.0 - smoothstep(0.0012, 0.0035, grain));
    if (grain < 0.008) h += drops(p * 41.0 + 7.3) / 41.0 * (1.0 - smoothstep(0.003, 0.008, grain));
    float run = smoothstep(0.6, 0.72, fbm(vec2(p.x * 38.0, p.y * 1.7 + uTime * 0.09)));
    h = h * 0.32 + run * steep * 0.001 * (1.0 - smoothstep(0.006, 0.02, grain));
    return h * uRain;
  }
`;

/** The flat place on the face: from above on flat parts, from the side or the front on steep ones. */
const PLACE = /* glsl */ `
  vec3 side = abs(vCarFace);
  bool flatPart = side.y > max(side.x, side.z);
  vec2 p = flatPart ? vCar.xz : side.x > side.z ? vCar.zy : vCar.xy;
  float grain = length(fwidth(p));
`;

/** Tilts the surface by the slope of gHeight. */
const BUMPS = /* glsl */ `#include <normal_fragment_maps>
  {
    vec3 dx = dFdx(-vViewPosition);
    vec3 dy = dFdy(-vViewPosition);
    vec3 r1 = cross(dy, normal);
    vec3 r2 = cross(normal, dx);
    float det = dot(dx, r1);
    vec3 slope = sign(det) * (dFdx(gHeight) * r1 + dFdy(gHeight) * r2);
    normal = normalize(max(abs(det), 1e-9) * normal - slope);
  }`;

/**
 * A thin layer of lacquer that mirrors the sky over the colour below it, for one more look at the sky picture.
 * `base` is how much it mirrors seen straight on. Where there is no sky picture, the general light stands in for it.
 */
const lacquer = (base: string) => /* glsl */ `#include <lights_fragment_end>
  {
    float facing = saturate(dot(geometryNormal, geometryViewDir));
    float coat = mix(${base}, 1.0, 0.85 * pow(1.0 - facing, 5.0)) * (1.0 - gDirt) * smoothstep(1.0, 0.4, material.roughness);
    vec3 way = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, geometryNormal), viewMatrix);
    #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
      vec3 mirrored = getIBLRadiance(geometryViewDir, geometryNormal, 0.03);
    #else
      vec3 mirrored = irradiance * RECIPROCAL_PI * (0.7 + 0.9 * smoothstep(0.0, 0.5, way.y));
    #endif
    // Below the horizon it mirrors the dark road.
    mirrored *= mix(0.28, 1.0, smoothstep(-0.22, 0.04, way.y));
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, mirrored, coat);
  }`;

/** Road dirt: a film low on the body, thicker round the wheels, washed into streaks by the rain. */
const DIRT = /* glsl */ `
  float cloud = fbm(p * 3.1 + 2.0);
  float washed = fbm(vec2(p.x * 11.0, p.y * 1.3));
  gDirt = smoothstep(0.66, 0.1, vCar.y + (cloud - 0.5) * 0.45) * (0.25 + 0.75 * washed);
  float wheel = min(length(vCar.zy - vec2(-1.36, 0.33)), length(vCar.zy - vec2(1.32, 0.33)));
  gDirt += smoothstep(0.62, 0.4, wheel) * cloud * 0.4 * step(0.6, abs(vCar.x));
  gDirt = clamp(gDirt * 0.85, 0.0, 0.8);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.062, 0.05) * (0.7 + 0.6 * washed), gDirt);
`;

/** Rows of blue and yellow blocks along both sides. Their edges are softened over one pixel. */
const BLOCKS = /* glsl */ `
  {
    float along = (0.27 - vCar.z) / 0.375;
    float turn = abs(fract(along * 0.5 + 0.25) - 0.5) - 0.25;
    float row = vCar.y - 0.7;
    float a = clamp(turn / max(fwidth(turn), 1e-5), -0.5, 0.5) * 2.0;
    float b = clamp(row / max(fwidth(row), 1e-5), -0.5, 0.5) * 2.0;
    vec3 block = mix(vec3(0.72, 0.68, 0.02), vec3(0.008, 0.045, 0.36), 0.5 - 0.5 * a * b);
    float band = 0.18 - abs(row);
    float inside = clamp(band / max(fwidth(band), 1e-5) + 0.5, 0.0, 1.0) * step(0.74, abs(vCar.x)) * step(abs(vCar.x), 0.93);
    diffuseColor.rgb = mix(diffuseColor.rgb, block, inside);
  }
`;

interface Changes {
  key: string;
  /** Runs once the colour is known. May set gDirt and gHeight. */
  colour: string;
  roughness?: string;
  metalness?: string;
  glow?: string;
  /** Mirrors the sky this much, seen straight on. */
  mirror?: string;
  /** Runs just before the colour is written. */
  last?: string;
}

function changed(options: MeshStandardMaterialParameters, { key, colour, roughness = '', metalness = '', glow = '', mirror, last = '' }: Changes): MeshStandardMaterial {
  const material = new MeshStandardMaterial(options);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tNoise: getNoise(), uRain: carRain, uTime: wet.uTime, uPulse: glowTime });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCar;\nvarying vec3 vCarFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = position;\nvCarFace = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{\n${PLACE}\n${colour}\n}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${roughness}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${metalness}`)
      .replace('#include <normal_fragment_maps>', BUMPS)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${glow}`)
      .replace('#include <opaque_fragment>', `${last}\n#include <opaque_fragment>`);
    if (mirror) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', lacquer(mirror));
  };
  material.customProgramCacheKey = () => `car-${key}`;
  return material;
}

/** How rough undamaged paint is under its lacquer. */
export const PAINT_ROUGHNESS = 0.36;

/** Lacquered bodywork with rain drops on it and dirt low down. */
export function carPaint({ police = false, ...options }: MeshStandardMaterialParameters & { police?: boolean } = {}): MeshStandardMaterial {
  return changed(
    { ...SKIN, roughness: PAINT_ROUGHNESS, metalness: police ? 0 : 0.4, ...options },
    {
      key: police ? 'police' : 'paint',
      colour: `${police ? BLOCKS : ''}${DIRT}
        gHeight = water(p, flatPart ? 0.0 : 1.0, grain) * (1.0 - gDirt);`,
      roughness: 'roughnessFactor = mix(roughnessFactor, 0.85, gDirt);',
      metalness: 'metalnessFactor *= 1.0 - gDirt;',
      mirror: '0.05',
    },
  );
}

/** Dark glass with the seats showing through. What it mirrors stays bright, however clear the glass is. */
export function carGlass(options: MeshStandardMaterialParameters = {}): MeshStandardMaterial {
  return changed(
    { ...GLASS, ...options },
    {
      key: 'glass',
      colour: 'gHeight = water(p, 0.6, grain);',
      mirror: '0.05',
      last: 'diffuseColor.a = clamp(diffuseColor.a + dot(totalSpecular, vec3(0.6)), 0.0, 1.0);',
    },
  );
}

/** Everything else: plastic, rubber, seats and bare metal, which is marked in the fourth number of the colour. */
export function carParts({ wheel = false, ...options }: MeshStandardMaterialParameters & { wheel?: boolean } = {}): MeshStandardMaterial {
  return changed(
    { vertexColors: true, roughness: 0.55, ...options },
    {
      key: wheel ? 'wheel' : 'parts',
      colour: wheel
        ? // Brake dust and road dirt, thickest near the rim.
          `gDirt = clamp(fbm(vCar.yz * 9.0) * 0.5 * smoothstep(0.03, 0.2, length(vCar.yz)), 0.0, 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.043, 0.036), gDirt);`
        : DIRT,
      roughness: 'roughnessFactor = mix(mix(0.24, roughnessFactor, vColor.a), 0.85, gDirt);',
      // Not fully metal, so it still has a colour where there is no sky to mirror.
      metalness: 'metalnessFactor = 0.75 * (1.0 - vColor.a);',
      mirror: 'mix(0.45, 0.015, vColor.a)',
    },
  );
}

/** Lamps of a parked police car: faint headlights and tail lights, and a light bar whose two halves take turns like the halos do. */
export function policeLamps(): MeshStandardMaterial {
  return changed(
    { vertexColors: true, roughness: 0.3 },
    {
      key: 'police-lamps',
      colour: '',
      glow: /* glsl */ `
        float wave = pow(max(0.0, sin(uPulse / ${PULSE_SECONDS.toFixed(3)} * 6.28318) * sign(vCar.x)), 0.6);
        totalEmissiveRadiance += vColor.rgb * (vCar.y > 1.45 ? 0.12 + 7.0 * wave : 0.15);`,
    },
  );
}
