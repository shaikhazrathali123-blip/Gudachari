import { type CanvasTexture, Matrix4, MeshStandardMaterial, type Texture } from 'three';
import { HASH, NOISE, getNoise } from './noise';

/** What the wet ground reflects. Filled by Reflections each frame and read by every wet material. */
export const wet = {
  tReflect: { value: null as Texture | null },
  uReflect: { value: new Matrix4() },
  uTime: { value: 0 },
};

/** Rings from raindrops, for puddles and the sea. Needs HASH. */
export const RIPPLE = /* glsl */ `
  // Rings spreading from raindrops. Returns a slope to bend the reflection with.
  vec2 ripple(vec2 p, float t) {
    vec2 cell = floor(p);
    vec2 slope = vec2(0.0);
    for (int x = 0; x <= 1; x++) for (int y = 0; y <= 1; y++) {
      vec2 c = cell + vec2(float(x), float(y)) - step(fract(p), vec2(0.5));
      float h = hash21(c);
      float age = fract(t * 1.3 + h);
      vec2 centre = c + 0.35 + 0.3 * vec2(hash21(c + 7.7 + floor(t * 1.3 + h)), hash21(c + 3.1 + floor(t * 1.3 + h)));
      vec2 d = p - centre;
      float r = length(d);
      float ring = sin((r - age * 0.6) * 34.0) * (1.0 - smoothstep(0.0, 0.09, abs(r - age * 0.6))) * (1.0 - age);
      slope += d / max(r, 0.01) * ring;
    }
    return slope;
  }
`;

/** Values that decide how the wet ground looks. */
const LOOK = {
  damp: 0.66,
  /** Darkening of the soaked ground round a puddle, and under its water. */
  film: 0.42,
  water: 0.26,
  /** The line of dirt that dries at the edge. */
  dirt: 0.4,
};

interface WetOptions {
  map: CanvasTexture;
  roughness: number;
  /** 0 for none, 1 for standing water nearly everywhere. */
  puddles: number;
  /** Raindrop rings in the puddles. Skipped when graphics are light. */
  ripples: boolean;
}

/** Rain-soaked ground: darker, shinier, with puddles that mirror the lights and scenery. */
export function wetMaterial({ map, roughness, puddles, ripples }: WetOptions): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ map, roughness, envMapIntensity: 0.5 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, wet, { tNoise: getNoise() });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround;\nvarying vec4 vMirror;\nuniform mat4 uReflect;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvec4 groundAt = modelMatrix * vec4(transformed, 1.0);\nvGround = groundAt.xyz;\nvMirror = uReflect * groundAt;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vGround;
        varying vec4 vMirror;
        uniform sampler2D tReflect;
        uniform float uTime;
        float gPuddle;
        float gGrain;
        ${HASH}
        ${NOISE}
${RIPPLE}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
        gGrain = fbm(vGround.xz * 5.0);
        // The fine noise makes the edge follow small bumps in the ground.
        float level = fbm(vGround.xz * 0.27) + (gGrain - 0.47) * 0.04 - ${(0.76 - puddles * 0.32).toFixed(3)};
        gPuddle = smoothstep(-0.018, 0.02, level);
        float soaked = smoothstep(-0.15, 0.0, level);
        float dirt = smoothstep(-0.05, -0.016, level) * (1.0 - gPuddle);
        roughnessFactor = mix(mix(roughnessFactor, 0.3, soaked * 0.6), 0.06, gPuddle);
        float groundTone = dot(diffuseColor.rgb, vec3(0.333));
        diffuseColor.rgb *= mix(mix(${LOOK.damp.toFixed(2)}, ${LOOK.film.toFixed(2)}, soaked), ${LOOK.water.toFixed(2)}, gPuddle);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.060, 0.050, 0.037), dirt * ${LOOK.dirt.toFixed(2)});`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          // The picture's own light and dark stand in for its bumps, close by and out of the water.
          float bump = groundTone * 0.005 * (1.0 - gPuddle) * (1.0 - smoothstep(4.0, 13.0, length(vViewPosition)));
          vec3 dx = dFdx(-vViewPosition);
          vec3 dy = dFdy(-vViewPosition);
          vec3 r1 = cross(dy, normal);
          vec3 r2 = cross(normal, dx);
          float det = dot(dx, r1);
          normal = normalize(max(abs(det), 1e-9) * normal - sign(det) * (dFdx(bump) * r1 + dFdy(bump) * r2));
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 eye = normalize(cameraPosition - vGround);
          float away = length(cameraPosition - vGround);
          vec2 uv = vMirror.xy / vMirror.w;
          vec2 bend = (vec2(gGrain, fbm(vGround.xz * 5.0 + 13.0)) - 0.5) * 0.02 * (1.0 - gPuddle);
          ${ripples ? 'if (away < 14.0 && gPuddle > 0.02) bend += ripple(vGround.xz * 2.2, uTime) * 0.012 * gPuddle * (1.0 - away / 14.0);' : ''}
          uv += bend;
          // Wet but not flooded ground smears lights towards the viewer.
          float smear = mix(0.05, 0.004, gPuddle);
          vec3 mirrored = texture2D(tReflect, uv).rgb * 0.34
            + texture2D(tReflect, uv + vec2(0.0, smear)).rgb * 0.22 + texture2D(tReflect, uv - vec2(0.0, smear)).rgb * 0.22
            + texture2D(tReflect, uv + vec2(0.002, smear * 2.1)).rgb * 0.11 + texture2D(tReflect, uv - vec2(0.002, smear * 2.1)).rgb * 0.11;
          float fresnel = 0.03 + 0.97 * pow(1.0 - clamp(eye.y, 0.0, 1.0), 4.0);
          float amount = clamp(fresnel * mix(0.6, 1.15, gPuddle) + 0.05 * gPuddle, 0.0, 0.92);
          outgoingLight = mix(outgoingLight, mirrored, amount);
        }
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `wet-2-${puddles}-${ripples}`;
  return material;
}
