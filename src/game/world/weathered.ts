import { MeshStandardMaterial, type MeshStandardMaterialParameters } from 'three';
import { NOISE, getNoise } from './noise';

export type Surface = 'wood' | 'metal' | 'paint' | 'concrete' | 'cloth';

/**
 * What each surface does to its colour. `p` is the place on the face in metres, `p.y` upwards on walls.
 * Sets `c` (colour), `rough` (added roughness) and `h` (height of the small bumps, in metres).
 */
const LOOKS: Record<Surface, string> = {
  wood: /* glsl */ `
    float grain = fbm(vec2(p.x * 1.1, p.y * 26.0));
    float patchy = fbm(p * 1.6 + 5.0);
    c *= 0.5 + 0.75 * grain + 0.35 * (patchy - 0.5);
    c = mix(c, c * vec3(0.72, 0.84, 0.7), smoothstep(0.52, 0.7, patchy) * 0.6);
    rough = (grain - 0.5) * 0.5;
    h = grain * 0.004;`,
  metal: /* glsl */ `
    float patchy = fbm(p * 2.6);
    float fine = fbm(p * 17.0);
    float drip = fbm(vec2(p.x * 9.0, p.y * 0.7));
    float rust = smoothstep(0.55, 0.68, patchy * 0.62 + fine * 0.2 + drip * 0.24);
    c *= 0.78 + 0.44 * fine;
    c = mix(c, vec3(0.17, 0.068, 0.03) * (0.6 + 0.9 * fine), rust * 0.85);
    rough = rust * 0.35 + (fine - 0.5) * 0.25;
    h = fine * mix(0.0008, 0.004, rust);`,
  paint: /* glsl */ `
    float patchy = fbm(p * 2.1 + 9.0);
    float fine = fbm(p * 21.0);
    float drip = fbm(vec2(p.x * 7.0, p.y * 0.5));
    c *= 0.72 + 0.3 * drip + 0.26 * patchy;
    float worn = fbm(p * 5.3 + 4.0);
    float chip = smoothstep(0.56, 0.66, worn * 0.42 + fine * 0.34 + fbm(p * 47.0) * 0.26);
    c = mix(c, c * 0.5 + vec3(0.02, 0.015, 0.01), chip * 0.6);
    rough = chip * 0.3 + (drip - 0.5) * 0.3;
    h = fine * 0.0012 - chip * 0.002;`,
  concrete: /* glsl */ `
    float patchy = fbm(p * 0.9);
    float fine = fbm(p * 14.0);
    float drip = fbm(vec2(p.x * 3.2, p.y * 0.35) + 3.0);
    c *= 0.5 + 0.42 * patchy + 0.38 * fine + 0.3 * (drip - 0.3);
    c = mix(c, c * vec3(0.5, 0.58, 0.46), smoothstep(0.5, 0.66, drip) * 0.6);
    rough = (fine - 0.5) * 0.4;
    h = fine * 0.005;`,
  cloth: /* glsl */ `
    float soak = fbm(p * 1.9 + 2.0);
    float wet = max(smoothstep(0.14, 0.0, vWorn.y), smoothstep(0.47, 0.6, soak) * 0.75);
    float weave = sin(p.x * 900.0) * sin(p.y * 900.0);
    c *= (0.9 + 0.2 * fbm(p * 9.0)) * mix(1.0, 0.5, wet);
    rough = -0.42 * wet;
    h = fbm(p * 7.0) * 0.005 + weave * 0.0001 * (1.0 - far);`,
};

type Options = MeshStandardMaterialParameters & {
  /** Rain splashes darken the lowest half metre of things that stand on the ground. */
  splash?: boolean;
};

/** A normal material with dirt, rust or grain worked out from the position, so shapes need no pictures or UVs. */
export function weathered(surface: Surface, { splash = true, ...options }: Options = {}): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.6, ...options });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tNoise = getNoise();
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorn;\nvarying vec3 vWornFace;')
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
        {
          vec4 worn = vec4(transformed, 1.0);
          vec3 face = normal;
          #ifdef USE_INSTANCING
            worn = instanceMatrix * worn;
            face = mat3(instanceMatrix) * face;
          #endif
          vWorn = (modelMatrix * worn).xyz;
          vWornFace = mat3(modelMatrix) * face;
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorn;\nvarying vec3 vWornFace;\nfloat gRough = 0.0;\nfloat gHeight = 0.0;\n${NOISE}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          vec3 side = abs(vWornFace);
          vec2 p = side.y > max(side.x, side.z) ? vWorn.xz : side.x > side.z ? vWorn.zy : vWorn.xy;
          float far = smoothstep(4.0, 16.0, length(vViewPosition));
          vec3 c = diffuseColor.rgb;
          float rough = 0.0;
          float h = 0.0;
          ${LOOKS[surface]}
          ${splash ? 'c *= 1.0 - 0.45 * smoothstep(0.5, 0.0, vWorn.y + (fbm(p * 3.0) - 0.5) * 0.5) * step(-0.3, vWorn.y);' : ''}
          diffuseColor.rgb = c;
          gRough = rough;
          gHeight = h * (1.0 - far);
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + gRough, 0.12, 1.0);')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          vec3 dx = dFdx(-vViewPosition);
          vec3 dy = dFdy(-vViewPosition);
          vec3 r1 = cross(dy, normal);
          vec3 r2 = cross(normal, dx);
          float det = dot(dx, r1);
          vec3 slope = sign(det) * (dFdx(gHeight) * r1 + dFdy(gHeight) * r2);
          normal = normalize(max(abs(det), 1e-9) * normal - slope);
        }`,
      );
  };
  material.customProgramCacheKey = () => `worn-${surface}-${splash}`;
  return material;
}
