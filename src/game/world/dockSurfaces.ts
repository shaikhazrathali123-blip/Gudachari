import { MeshStandardMaterial, type MeshStandardMaterialParameters, Vector3 } from 'three';
import { HASH, NOISE, getNoise } from './noise';

/**
 * What each part of a dock building is made of. Every corner carries one of these numbers, so a whole
 * building of brick, iron and wood is one shape, one material and one draw call.
 */
export const SKIN = {
  /** Painted metal. Takes the colour of its copy, for example of one container. */
  paint: 0,
  /** Metal that keeps its own colour. */
  metal: 1,
  brick: 2,
  /** Wavy iron sheets with upright ribs. */
  iron: 3,
  /** Roller doors: ribs that lie flat. */
  slats: 4,
  concrete: 5,
  wood: 6,
  /** Nets, ropes, rubber and other dull things. */
  dull: 7,
  /** Shines by itself. */
  glow: 8,
  /** The deep ribs of a container, for those too far off to need real ones. */
  ribs: 9,
  /** Concrete under lime wash, which takes the colour of its copy. Most walls in Vizag are like this. */
  plaster: 10,
} as const;
export type Skin = keyof typeof SKIN;

/** `p` is the place on the face in metres, `q` the same but different for every copy, `near` fades fine detail out. */
const LOOKS = /* glsl */ `
  float kind = floor(vSkin + 0.5);
  float patchy = fbm(q * 1.9);
  float fine = fbm(q * 17.0);
  float drip = fbm(vec2(q.x * 7.0, q.y * 0.5) + 3.0);
  if (kind == 2.0) {
    vec2 size = vec2(0.225, 0.075);
    float row = floor(p.y / size.y);
    vec2 b = vec2(p.x / size.x + 0.5 * mod(row, 2.0), p.y / size.y);
    vec2 f = fract(b);
    vec2 cell = floor(b);
    float id = hash21(cell + floor(vShift * 7.0));
    float id2 = hash21(cell.yx + 31.7);
    vec2 d = min(f, 1.0 - f) * size;
    float soft = max(0.004, px * 1.2);
    float detail = 1.0 - smoothstep(0.02, 0.07, px);
    float gap = mix(0.2, 1.0 - smoothstep(0.004, 0.004 + soft, min(d.x, d.y)), detail);
    // Every brick has its own shade, and a few are burnt nearly black.
    vec3 brick = c * (0.62 + 0.72 * mix(0.5, id, max(detail, 0.35)));
    brick = mix(brick, brick * vec3(1.22, 0.92, 0.76), step(0.66, id2) * 0.5);
    brick *= 1.0 - 0.55 * step(0.93, id2);
    brick *= 0.72 + 0.56 * fine;
    vec3 mortar = vec3(0.17, 0.16, 0.145) * (0.6 + 0.7 * fine);
    c = mix(brick, mortar, gap * 0.8);
    // Soot, salt and green damp.
    c *= 0.5 + 0.62 * smoothstep(0.25, 0.7, fbm(q * 0.45 + 11.0) + (drip - 0.5) * 0.5);
    c = mix(c, vec3(0.3, 0.3, 0.29), smoothstep(0.6, 0.78, patchy * 0.7 + drip * 0.36) * 0.35);
    c = mix(c, c * vec3(0.5, 0.66, 0.42), smoothstep(0.52, 0.68, drip) * smoothstep(3.0, 0.2, vWorn.y) * 0.8);
    rough = 0.25 + gap * 0.15 - 0.3 * smoothstep(0.5, 0.7, drip);
    vec2 edge = vec2(f.x < 0.5 ? 1.0 : -1.0, f.y < 0.5 ? 1.0 : -1.0) * smoothstep(0.004 + soft * 1.6, 0.004, d);
    bend = edge * 0.75 * detail + vec2(id - 0.5, id2 - 0.5) * 0.12 * detail;
    h = fine * 0.004;
  } else if (kind == 3.0 || kind == 9.0 || kind == 4.0) {
    float pitch = kind == 9.0 ? 0.28 : kind == 4.0 ? 0.105 : 0.16;
    float along = (kind == 4.0 ? p.y : p.x) / pitch;
    float detail = 1.0 - smoothstep(0.16, 0.45, fwidth(along));
    float wave = sin(along * 6.28318);
    float lean = cos(along * 6.28318);
    if (kind != 3.0) {
      // Flat tops with steep sides.
      wave = clamp(wave * 2.4, -1.0, 1.0);
      lean *= smoothstep(1.0, 0.75, abs(wave)) * 1.7;
    }
    float slope = lean * (kind == 4.0 ? 0.55 : 0.75) * detail;
    bend = kind == 4.0 ? vec2(0.0, slope) : vec2(slope, 0.0);
    c *= mix(0.82, 0.68 + 0.32 * wave * 0.5 + 0.16, detail);
    float seam = kind == 3.0 ? smoothstep(0.16, 0.0, abs(fract(p.y / 2.3 + 0.12) - 0.5) * 2.3 - 0.02) : 0.0;
    float rust = smoothstep(0.52, 0.7, patchy * 0.5 + drip * 0.36 + fine * 0.16 + seam * 0.12);
    c *= 0.66 + 0.5 * drip + 0.16 * fine;
    c = mix(c, vec3(0.15, 0.062, 0.028) * (0.5 + fine), rust * (kind == 3.0 ? 0.9 : 0.7));
    c *= 1.0 - seam * 0.35;
    rough = rust * 0.4 + (fine - 0.5) * 0.25;
    h = fine * 0.002;
  } else if (kind == 5.0 || kind == 10.0) {
    c *= 0.45 + 0.4 * patchy + 0.4 * fine + 0.3 * (drip - 0.3);
    c = mix(c, c * vec3(0.5, 0.6, 0.44), smoothstep(0.5, 0.66, drip) * 0.6);
    c *= 1.0 - 0.5 * smoothstep(0.012, 0.0, abs(patchy - 0.5)) * near;
    rough = (fine - 0.5) * 0.4;
    h = fine * 0.005;
  } else if (kind == 6.0) {
    float grain = fbm(vec2(q.x * 1.3, q.y * 26.0));
    c *= 0.5 + 0.7 * grain + 0.3 * (patchy - 0.5);
    rough = (grain - 0.5) * 0.4;
    h = grain * 0.004;
  } else if (kind == 7.0) {
    c *= 0.6 + 0.8 * fine;
    rough = 0.3;
    h = fine * 0.008;
  } else if (kind < 2.0) {
    // Old paint: streaks, chips along the way and rust that runs down from them.
    float rust = smoothstep(0.55, 0.68, patchy * 0.5 + fine * 0.24 + drip * 0.3);
    float chip = smoothstep(0.6, 0.66, fine * 0.66 + patchy * 0.38);
    c *= 0.66 + 0.4 * drip + 0.22 * fine;
    c = mix(c, c * 0.45, chip * 0.55);
    c = mix(c, vec3(0.16, 0.062, 0.026) * (0.5 + fine), rust * 0.82);
    rough = rust * 0.4 + (fine - 0.5) * 0.25;
    h = fine * mix(0.001, 0.005, rust);
  }`;

export interface WallLamp {
  /** In the shape's own space, a little in front of the wall. */
  at: readonly [number, number, number];
  /** How bright. About 1 for an ordinary lamp. */
  power: number;
}

type Options = MeshStandardMaterialParameters & { lamps?: readonly WallLamp[] };

/** The one material of everything in Dockside. Wall lamps are worked out here, so they cost no real lights. */
export function dockMaterial({ lamps = [], ...options }: Options = {}): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.62, metalness: 0.08, vertexColors: true, ...options });
  const n = lamps.length;
  const uLamp = { value: lamps.map((l) => new Vector3(...l.at)) };
  const uPower = { value: lamps.map((l) => l.power) };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tNoise = getNoise();
    if (n) Object.assign(shader.uniforms, { uLamp, uPower });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute float skin;
        attribute vec2 place;
        varying float vSkin;
        varying vec2 vPlace;
        varying vec2 vShift;
        varying vec3 vWorn;
        ${n ? `uniform vec3 uLamp[${n}];\nvarying vec3 vLamp[${n}];` : ''}`,
      )
      .replace(
        '#include <color_vertex>',
        /* glsl */ `#include <color_vertex>
        #ifdef USE_INSTANCING_COLOR
          // Only painted parts and walls take the colour of their copy.
          if (skin > 0.5 && skin != 2.0 && skin != 9.0 && skin != 3.0 && skin != 10.0) vColor.rgb = color.rgb;
        #endif`,
      )
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
        {
          mat4 whole = modelMatrix;
          vShift = vec2(0.0);
          #ifdef USE_INSTANCING
            whole = modelMatrix * instanceMatrix;
            vShift = instanceMatrix[3].xz + instanceMatrix[3].y * 1.7;
          #endif
          vWorn = (whole * vec4(transformed, 1.0)).xyz;
          vSkin = skin;
          vPlace = place;
          ${n ? `for (int i = 0; i < ${n}; i++) vLamp[i] = (viewMatrix * whole * vec4(uLamp[i], 1.0)).xyz;` : ''}
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying float vSkin;
        varying vec2 vPlace;
        varying vec2 vShift;
        varying vec3 vWorn;
        ${n ? `uniform float uPower[${n}];\nvarying vec3 vLamp[${n}];` : ''}
        float gRough = 0.0;
        float gHeight = 0.0;
        vec2 gBend = vec2(0.0);
        vec3 gGlow = vec3(0.0);
        ${HASH}
        ${NOISE}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          vec2 p = vPlace;
          vec2 q = p + vShift;
          vec2 wide = fwidth(p);
          float px = max(wide.x, wide.y);
          float near = 1.0 - smoothstep(4.0, 18.0, length(vViewPosition));
          vec3 c = diffuseColor.rgb;
          float rough = 0.0;
          float h = 0.0;
          vec2 bend = vec2(0.0);
          ${LOOKS}
          // Rain splashes dirt over the lowest half metre.
          c *= 1.0 - 0.45 * smoothstep(0.55, 0.0, vWorn.y + (patchy - 0.5) * 0.5) * step(-0.4, vWorn.y) * step(kind, 7.5);
          if (kind == 8.0) gGlow = c;
          diffuseColor.rgb = c;
          gRough = rough;
          gHeight = h * near;
          gBend = bend;
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + gRough, 0.14, 1.0);')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 dx = dFdx(-vViewPosition);
          vec3 dy = dFdy(-vViewPosition);
          vec3 r1 = cross(dy, normal);
          vec3 r2 = cross(normal, dx);
          float det = dot(dx, r1);
          float hx = dFdx(gHeight) + dot(gBend, dFdx(vPlace));
          float hy = dFdy(gHeight) + dot(gBend, dFdy(vPlace));
          normal = normalize(max(abs(det), 1e-9) * normal - sign(det) * (hx * r1 + hy * r2));
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
        totalEmissiveRadiance += gGlow * 2.6;
        ${n
          ? /* glsl */ `for (int i = 0; i < ${n}; i++) {
          vec3 to = vLamp[i] + vViewPosition;
          float far2 = dot(to, to);
          if (far2 > 49.0) continue;
          float facing = max(0.0, dot(normal, to) / sqrt(far2));
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.6, 0.27) * (uPower[i] * facing * 2.6 / (0.25 + far2) * smoothstep(49.0, 9.0, far2));
        }`
          : ''}`,
      );
  };
  material.customProgramCacheKey = () => `dock-${n}`;
  return material;
}

/** Paint and paper stuck on walls: it fades, flakes and streaks. `age` on each corner says how much. */
export function pictureMaterial(options: MeshStandardMaterialParameters, glass: boolean): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, ...options });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tNoise = getNoise();
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float age;\nvarying float vAge;\nvarying vec3 vWorn;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvAge = age;\nvWorn = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vAge;\nvarying vec3 vWorn;\n${NOISE}`);
    if (glass) {
      // Here age is how brightly the room behind is lit.
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vAge;');
    } else {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
        {
          vec2 p = vec2(vWorn.x + vWorn.z, vWorn.y) + 3.7;
          float flake = fbm(p * 4.0) * 0.42 + fbm(p * 21.0) * 0.46 + fbm(vec2(p.x * 9.0, p.y * 0.6)) * 0.12;
          diffuseColor.a *= 1.0 - smoothstep(0.92 - vAge * 0.55, 1.12 - vAge * 0.55, flake);
          diffuseColor.a *= 1.0 - vAge * 0.35;
          diffuseColor.rgb *= 0.6 + 0.6 * fbm(p * 3.0);
        }`,
      );
    }
  };
  material.customProgramCacheKey = () => `dock-picture-${glass}`;
  return material;
}
