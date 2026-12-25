import { type CanvasTexture, Matrix4, MeshStandardMaterial, type Texture } from 'three';
import { HASH, NOISE, getNoise } from './noise';

/** What the wet ground reflects. Filled by Reflections each frame and read by every wet material. */
export const wet = {
  tReflect: { value: null as Texture | null },
  uReflect: { value: new Matrix4() },
  uTime: { value: 0 },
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
        ${HASH}
        ${NOISE}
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
            float ring = sin((r - age * 0.6) * 34.0) * smoothstep(0.09, 0.0, abs(r - age * 0.6)) * (1.0 - age);
            slope += d / max(r, 0.01) * ring;
          }
          return slope;
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `#include <roughnessmap_fragment>
        gPuddle = smoothstep(${(0.72 - puddles * 0.34).toFixed(3)}, ${(0.8 - puddles * 0.3).toFixed(3)}, fbm(vGround.xz * 0.27));
        roughnessFactor = mix(roughnessFactor, 0.08, gPuddle);
        diffuseColor.rgb *= mix(0.62, 0.34, gPuddle);`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          vec3 eye = normalize(cameraPosition - vGround);
          float away = length(cameraPosition - vGround);
          vec2 uv = vMirror.xy / vMirror.w;
          vec2 bend = (vec2(fbm(vGround.xz * 5.0), fbm(vGround.xz * 5.0 + 13.0)) - 0.5) * 0.02 * (1.0 - gPuddle);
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
  material.customProgramCacheKey = () => `wet-${puddles}-${ripples}`;
  return material;
}
