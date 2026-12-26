'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  AdditiveBlending, type Camera, Color, DepthTexture, Matrix4, NoBlending, type PerspectiveCamera, RGBFormat, type Scene, ShaderMaterial,
  type ShaderMaterialParameters, UnsignedInt101111Type, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { mist } from '../world/dawn';
import { HASH, NOISE, getNoise } from '../world/noise';
import { focus } from './focus';
import { useSettings } from './store';

/** Everything that decides the look of the final picture. */
const LOOK = {
  exposure: 1.1,

  /** Light that spreads round bright things. `haze` is the part that even dim things give. */
  bloom: 0.16,
  haze: 0.05,
  brightFrom: 0.7,
  brightTo: 1.6,

  /** Soft shadows where things touch: strength, reach in metres, and how far away they still show. */
  contact: 0.65,
  contactReach: 0.45,
  contactFar: 28,

  /** Low mist: thickness, how fast it thins with height, the most it may hide, and its colour. */
  mist: 0.011,
  mistFall: 0.55,
  mistMost: 0.5,
  mistColour: new Color(0.085, 0.112, 0.135),

  /** Grade: teal in the dark parts, amber in the bright parts. */
  shadows: new Vector3(-0.012, 0.004, 0.013),
  lights: new Vector3(0.032, 0.008, -0.032),
  contrast: 0.2,
  /** Keeps dark areas readable. */
  lift: 0.014,
  saturation: 1.07,

  /** Brings out fine detail, which the smoothing of edges softens. 0 is off. */
  sharpen: 0.7,

  vignette: 0.55,
  focusVignette: 0.6,
  grain: 0.018,
  /** Raindrops on the lens, seen only against bright lights. */
  drops: 0.5,

  /** Extra samples per pixel. 0 uses only the smoothing in the final step. 4 gives cleaner thin wires but costs much more on Intel. */
  samples: 0,
};

/** Bloom sizes, as a part of the full picture. */
const STEPS = [4, 8, 16, 32] as const;

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/** Contact shadow in red and mist in green, at half size. */
const AIR = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tDepth;
  uniform mat4 uCamera;
  uniform vec4 uLens;
  uniform float uPixels;
  uniform float uTime;
  uniform float uMist;
  ${NOISE}
  // One divided by the distance. On a flat surface this changes evenly across the screen.
  float nearness(ivec2 at) {
    return mix(uLens.z, uLens.w, texelFetch(tDepth, at, 0).r);
  }
  void main() {
    ivec2 size = textureSize(tDepth, 0);
    ivec2 at = min(ivec2(gl_FragCoord.xy) * 2, size - 1);
    float raw = texelFetch(tDepth, at, 0).r;
    float w = mix(uLens.z, uLens.w, raw);
    float z = 1.0 / w;

    float open = 1.0;
    float reach = min(${LOOK.contactReach.toFixed(3)} * uPixels / z, 90.0);
    if (raw < 1.0 && z < ${LOOK.contactFar.toFixed(1)} && reach > 3.0) {
      // The tilt of the surface, from the neighbours that lie on the same surface.
      ivec2 last = size - 1;
      float right = nearness(min(at + ivec2(1, 0), last)) - w;
      float left = w - nearness(max(at - ivec2(1, 0), ivec2(0)));
      float above = nearness(min(at + ivec2(0, 1), last)) - w;
      float below = w - nearness(max(at - ivec2(0, 1), ivec2(0)));
      vec2 tilt = vec2(abs(right) < abs(left) ? right : left, abs(above) < abs(below) ? above : below);
      float facing = 1.0 / sqrt(1.0 + dot(tilt, tilt) * z * z * uPixels * uPixels);
      // How far do six points round this one stand out in front of the surface? Things much further out are something else.
      // Four different patterns repeat over 2 x 2 pixels, and the final step averages them.
      ivec2 cell = ivec2(gl_FragCoord.xy) & 1;
      float pattern = float(cell.x + cell.y * 2);
      float hidden = 0.0;
      for (int i = 0; i < 6; i++) {
        float turn = pattern * 0.2618 + float(i) * 1.0472;
        float part = (mod(float(i) * 2.0, 6.0) + float(i / 3) + 0.5) / 6.0;
        vec2 offset = floor(vec2(cos(turn), sin(turn)) * max(2.0, reach * part) + 0.5);
        ivec2 there = at + ivec2(offset);
        if (any(lessThan(there, ivec2(0))) || any(greaterThan(there, last))) continue;
        float height = (nearness(there) - w - dot(tilt, offset)) * z * z * facing;
        float wide = ${LOOK.contactReach.toFixed(3)} * part;
float beyond = height * ${(0.5 / LOOK.contactReach).toFixed(3)};
        hidden += smoothstep(0.08 * wide + 0.004, 0.7 * wide + 0.006, height) / (1.0 + beyond * beyond);
      }
      open = 1.0 - min(1.0, hidden / 6.0 * 1.8) * ${LOOK.contact.toFixed(3)} * (1.0 - smoothstep(0.6, 1.0, z / ${LOOK.contactFar.toFixed(1)}));
    }

    float veil = 0.0;
    if (uMist > 0.0) {
      vec3 ray = mat3(uCamera) * vec3((vUv * 2.0 - 1.0) * uLens.xy, -1.0);
      float stretch = length(ray);
      vec3 dir = ray / stretch;
      vec3 eye = uCamera[3].xyz;
      float len = min(z * stretch, 140.0);
      // Adds up mist that gets thinner with height, all along the line of sight.
      float drop = dir.y * ${LOOK.mistFall.toFixed(3)};
      float x = drop * len;
      float sum = exp(-max(eye.y, -2.0) * ${LOOK.mistFall.toFixed(3)}) * (abs(x) < 0.001 ? len : (1.0 - exp(-x)) / drop);
      vec2 near = eye.xz + dir.xz * min(len, 9.0) * 0.8;
      vec2 far = eye.xz + dir.xz * min(len, 40.0) * 0.8;
      float cloud = 0.5 * fbm(near * 0.17 + uTime * vec2(0.10, 0.04)) + 0.5 * fbm(far * 0.07 - uTime * vec2(0.05, 0.02));
      veil = 1.0 - exp(-sum * ${LOOK.mist.toFixed(4)} * (0.2 + 1.7 * smoothstep(0.32, 0.64, cloud)));
      veil = min(veil, ${LOOK.mistMost.toFixed(3)}) * uMist;
    }
    gl_FragColor = vec4(open, veil, 0.0, 1.0);
  }
`;

/** Keeps the bright parts of the picture, at a quarter of its size. Four readings cover all 16 pixels. */
const BRIGHT = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  uniform vec2 uTexel;
  vec3 total = vec3(0.0);
  float weights = 0.0;
  void add(vec2 offset) {
    vec3 c = clamp(texture2D(tMap, vUv + offset * uTexel).rgb, 0.0, 24.0);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // Single very bright pixels count less, so small lights do not flicker.
    float w = 1.0 / (1.0 + l);
    total += c * (${LOOK.haze.toFixed(3)} + smoothstep(${LOOK.brightFrom.toFixed(3)}, ${LOOK.brightTo.toFixed(3)}, l)) * w;
    weights += w;
  }
  void main() {
    add(vec2(-1.0, -1.0));
    add(vec2(1.0, -1.0));
    add(vec2(-1.0, 1.0));
    add(vec2(1.0, 1.0));
    gl_FragColor = vec4(total / weights, 1.0);
  }
`;

/** Averages four readings. Used to make bloom smaller, and to blur it on the way back up. */
const SOFTEN = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  uniform vec2 uTexel;
  void main() {
    vec3 c = texture2D(tMap, vUv + vec2(-1.0, -1.0) * uTexel).rgb + texture2D(tMap, vUv + vec2(1.0, -1.0) * uTexel).rgb
      + texture2D(tMap, vUv + vec2(-1.0, 1.0) * uTexel).rgb + texture2D(tMap, vUv + vec2(1.0, 1.0) * uTexel).rgb;
    gl_FragColor = vec4(c * 0.25, 1.0);
  }
`;

const FINAL = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform sampler2D tAir;
  uniform vec2 uTexel;
  uniform vec2 uAirTexel;
  uniform float uAspect;
  uniform float uTime;
  uniform float uFocus;
  uniform vec3 uMistColour;
  uniform vec3 uShadows;
  uniform vec3 uLights;
  ${HASH}
  vec3 pixel(vec2 offset) {
    return max(textureLod(tScene, vUv + offset * uTexel, 0.0).rgb, 0.0);
  }
  // Brightness, about as the eye sees it.
  float tone(vec3 c) {
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    return l / (l + 0.2);
  }
  // Edges are smoothed in a squeezed range, so that a lamp does not eat into the dark things in front of it.
  vec3 squeezed(vec2 offset) {
    vec3 c = pixel(offset);
    return c / (1.0 + max(c.r, max(c.g, c.b)));
  }
  // FXAA: finds the direction of an edge and blends along it.
  vec3 smoothPicture() {
    vec3 m = pixel(vec2(0.0));
    vec4 around = vec4(tone(pixel(vec2(-1.0, 1.0))), tone(pixel(vec2(1.0, 1.0))), tone(pixel(vec2(-1.0, -1.0))), tone(pixel(vec2(1.0, -1.0))));
    float middle = tone(m);
    float low = min(middle, min(min(around.x, around.y), min(around.z, around.w)));
    float high = max(middle, max(max(around.x, around.y), max(around.z, around.w)));
    if (high - low > max(0.05, high * 0.12)) {
      vec2 dir = vec2((around.z + around.w) - (around.x + around.y), (around.x + around.z) - (around.y + around.w));
      float ease = max(dot(around, vec4(0.03125)), 0.0078125);
      dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + ease), -8.0, 8.0);
      vec3 near = 0.5 * (squeezed(dir * -0.166667) + squeezed(dir * 0.166667));
      vec3 wide = near * 0.5 + 0.25 * (squeezed(dir * -0.5) + squeezed(dir * 0.5));
      near /= max(1.0 - max(near.r, max(near.g, near.b)), 0.001);
      wide /= max(1.0 - max(wide.r, max(wide.g, wide.b)), 0.001);
      float level = tone(wide);
      m = level < low || level > high ? near : wide;
    }
    // Sharpens by the difference from the pixels around it. Limited, so that edges get no bright outline.
    float t = tone(m);
    float detail = (t - dot(around, vec4(0.25))) / max(t, 0.08);
    return m * clamp(1.0 + detail * ${LOOK.sharpen.toFixed(2)}, 0.8, 1.2);
  }
  // The same film curve that three uses when it draws straight to the screen (ACES), so both ways of drawing match.
  vec3 film(vec3 c) {
    const mat3 INTO = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
    const mat3 BACK = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
    c = INTO * (c * ${(LOOK.exposure / 0.6).toFixed(4)});
    c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    return clamp(BACK * c, 0.0, 1.0);
  }
  void main() {
    vec3 colour = smoothPicture();
    vec2 air = 0.25 * (textureLod(tAir, vUv - 0.5 * uAirTexel, 0.0).rg + textureLod(tAir, vUv + 0.5 * uAirTexel, 0.0).rg
      + textureLod(tAir, vUv + vec2(-0.5, 0.5) * uAirTexel, 0.0).rg + textureLod(tAir, vUv + vec2(0.5, -0.5) * uAirTexel, 0.0).rg);
    vec3 bloom = textureLod(tBloom, vUv, 0.0).rgb;

    // Bright things give their own light, so no shadow falls on them.
    float bright = dot(colour, vec3(0.2126, 0.7152, 0.0722));
    colour *= mix(air.r, 1.0, smoothstep(0.4, 1.6, bright));
    colour = mix(colour, uMistColour, air.g);

    float wetLens = 0.0;
    float shine = max(bloom.r, max(bloom.g, bloom.b));
    if (shine > 0.12) {
      vec2 g = vUv * vec2(uAspect, 1.0) * 11.0;
      vec2 cell = floor(g);
      float h = hash21(cell + 0.5);
      float life = uTime * 0.12 + h * 13.0;
      float k = hash21(cell + floor(life) * 3.7);
      vec2 centre = 0.5 + 0.3 * (vec2(k, fract(k * 17.3)) * 2.0 - 1.0);
      float r = length((fract(g) - centre) * vec2(1.0, 0.85));
      float size = 0.05 + 0.13 * fract(k * 41.7);
      wetLens = (1.0 - smoothstep(size * 0.6, size, r)) * (0.45 + 0.55 * r / size) * step(0.72, fract(k * 7.9));
      wetLens *= sin(fract(life) * 3.14159) * smoothstep(0.12, 0.6, shine) * ${LOOK.drops.toFixed(2)};
    }
    // Mist near a light glows with it.
    colour += bloom * ${LOOK.bloom.toFixed(3)} * (1.0 + air.g * 2.0 + wetLens);

    vec2 middle = vUv - 0.5;
    colour *= max(0.0, 1.0 - dot(middle, middle) * (${LOOK.vignette.toFixed(3)} + uFocus * ${LOOK.focusVignette.toFixed(3)}));

    // The grade works on values that are close to what the eye sees.
    vec3 g = sqrt(film(colour));
    g = mix(g, g * g * (3.0 - 2.0 * g), ${LOOK.contrast.toFixed(3)});
    float l = dot(g, vec3(0.2126, 0.7152, 0.0722));
    g = mix(vec3(l), g, ${LOOK.saturation.toFixed(3)});
    g += uShadows * (1.0 - l) * (1.0 - l) + uLights * smoothstep(0.3, 0.9, l);
    g = g * ${(1 - LOOK.lift).toFixed(4)} + ${LOOK.lift.toFixed(4)};
    // Film grain. It also hides steps of colour in the dark sky.
    g += (hash21(gl_FragCoord.xy + floor(uTime * 24.0) * vec2(5.3, 3.7)) - 0.5) * ${LOOK.grain.toFixed(4)} * (1.0 - 0.6 * l);
    g = clamp(g, 0.0, 1.0);
    // The screen wants sRGB. This is a close and cheap fit, from the square root of the light.
    gl_FragColor = vec4(g * (1.1301 - 0.1345 * g) + 0.0044 * step(0.001, g), 1.0);
  }
`;

const effect = (name: string, fragmentShader: string, uniforms: ShaderMaterialParameters['uniforms'], add = false) =>
  new ShaderMaterial({
    name: `Cinematic${name}`,
    vertexShader: VERTEX,
    fragmentShader,
    uniforms,
    blending: add ? AdditiveBlending : NoBlending,
    transparent: add,
    depthTest: false,
    depthWrite: false,
    // The final step has its own film curve.
    toneMapped: false,
  });

/** All pictures and shaders for one camera. */
class Effects {
  private readonly scene = new WebGLRenderTarget(4, 4, { format: RGBFormat, type: UnsignedInt101111Type, samples: LOOK.samples, depthTexture: new DepthTexture(4, 4, UnsignedIntType) });
  private readonly air = new WebGLRenderTarget(4, 4, { depthBuffer: false });
  private readonly blooms = STEPS.map(() => new WebGLRenderTarget(4, 4, { format: RGBFormat, type: UnsignedInt101111Type, depthBuffer: false }));
  private readonly quad = new FullScreenQuad();
  private readonly size = new Vector2();

  private readonly airMaterial = effect('Air', AIR, {
    tDepth: { value: this.scene.depthTexture },
    tNoise: getNoise(),
    uCamera: { value: new Matrix4() },
    uLens: { value: new Vector4() },
    uPixels: { value: 1 },
    uTime: { value: 0 },
    uMist: { value: 0 },
  });
  private readonly bright = effect('Bright', BRIGHT, { tMap: { value: this.scene.texture }, uTexel: { value: new Vector2() } });
  private readonly down = effect('Down', SOFTEN, { tMap: { value: null }, uTexel: { value: new Vector2() } });
  private readonly up = effect('Up', SOFTEN, { tMap: { value: null }, uTexel: { value: new Vector2() } }, true);
  private readonly final = effect('Final', FINAL, {
    tScene: { value: this.scene.texture },
    tBloom: { value: this.blooms[0]!.texture },
    tAir: { value: this.air.texture },
    uTexel: { value: new Vector2() },
    uAirTexel: { value: new Vector2() },
    uAspect: { value: 1 },
    uTime: { value: 0 },
    uFocus: { value: 0 },
    uMistColour: { value: new Color() },
    uShadows: { value: LOOK.shadows },
    uLights: { value: LOOK.lights },
  });

  /** Follows the size of the canvas, which changes with the window and with the automatic sharpness. */
  private resize(gl: WebGLRenderer): void {
    const { width, height } = gl.getDrawingBufferSize(this.size);
    if (width === this.scene.width && height === this.scene.height) return;
    this.scene.setSize(width, height);
    this.air.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
    this.blooms.forEach((b, i) => b.setSize(Math.max(2, Math.ceil(width / STEPS[i]!)), Math.max(2, Math.ceil(height / STEPS[i]!))));
    this.bright.uniforms.uTexel!.value.set(1 / width, 1 / height);
    this.final.uniforms.uTexel!.value.set(1 / width, 1 / height);
    this.final.uniforms.uAirTexel!.value.set(1 / this.air.width, 1 / this.air.height);
    this.final.uniforms.uAspect!.value = width / height;
  }

  private pass(gl: WebGLRenderer, material: ShaderMaterial, target: WebGLRenderTarget | null): void {
    this.quad.material = material;
    gl.setRenderTarget(target);
    this.quad.render(gl);
  }

  private soften(gl: WebGLRenderer, material: ShaderMaterial, from: WebGLRenderTarget, to: WebGLRenderTarget, reach: number): void {
    material.uniforms.tMap!.value = from.texture;
    material.uniforms.uTexel!.value.set(reach / from.width, reach / from.height);
    this.pass(gl, material, to);
  }

  render(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, dt: number): void {
    this.resize(gl);
    gl.setRenderTarget(this.scene);
    gl.render(scene, camera);

    const air = this.airMaterial.uniforms;
    const lens = camera.projectionMatrix.elements;
    air.uCamera!.value.copy(camera.matrixWorld);
    air.uLens!.value.set(1 / lens[0]!, 1 / lens[5]!, 1 / camera.near, 1 / camera.far);
    air.uPixels!.value = (lens[5]! * this.scene.height) / 2;
    air.uTime!.value = (air.uTime!.value + dt) % 600;
    air.uMist!.value = mist.amount * (1 - 0.5 * focus.amount);
    const final = this.final.uniforms;
    final.uTime!.value = air.uTime!.value;
    final.uFocus!.value = focus.amount;
    final.uMistColour!.value.copy(LOOK.mistColour).multiplyScalar(1 - 0.75 * focus.amount);

    // Every step below covers its whole picture, so clearing first would be wasted work.
    const { autoClear } = gl;
    gl.autoClear = false;
    this.pass(gl, this.airMaterial, this.air);
    const { blooms } = this;
    this.pass(gl, this.bright, blooms[0]!);
    for (let i = 1; i < blooms.length; i++) this.soften(gl, this.down, blooms[i - 1]!, blooms[i]!, 1);
    for (let i = blooms.length - 1; i > 0; i--) this.soften(gl, this.up, blooms[i]!, blooms[i - 1]!, 0.75);
    this.pass(gl, this.final, null);
    gl.autoClear = autoClear;
  }

  dispose(): void {
    for (const t of [this.scene, this.air, ...this.blooms]) t.dispose();
    for (const m of [this.airMaterial, this.bright, this.down, this.up, this.final]) m.dispose();
    this.quad.dispose();
  }
}

/** Has a priority above 0, so React Three Fiber leaves the drawing to it. All other useFrame work comes first. */
function Picture() {
  const effects = useMemo(() => new Effects(), []);
  useEffect(() => () => effects.dispose(), [effects]);
  useFrame(({ gl, scene, camera }, dt) => effects.render(gl, scene, camera as PerspectiveCamera, dt), 1);
  return null;
}

/**
 * Bloom, contact shadows, low mist, film curve, colour grade, smooth edges, vignette and grain.
 * With light graphics it does nothing, and React Three Fiber draws straight to the screen as before.
 */
export function CinematicCamera() {
  const light = useSettings((s) => s.lightGraphics);
  return light ? null : <Picture />;
}

/**
 * Use instead of gl.compile. Shaders that draw into the effects picture are different from those that draw to the
 * screen, so preparing the wrong ones would make the game stutter when things first come into view.
 */
export function compileForCamera(gl: WebGLRenderer, scene: Scene, camera: Camera): void {
  if (useSettings.getState().lightGraphics) {
    gl.compile(scene, camera);
    return;
  }
  const target = new WebGLRenderTarget(4, 4, { format: RGBFormat, type: UnsignedInt101111Type });
  gl.setRenderTarget(target);
  gl.compile(scene, camera);
  gl.setRenderTarget(null);
  target.dispose();
}
