import { BufferAttribute, BufferGeometry, InterleavedBufferAttribute, type MeshStandardMaterial, ShaderChunk, type Vector3 } from 'three';
import { NOISE, getNoise } from '../world/noise';

/** The parts that blender/people makes, one material each. */
type Part = 'skin' | 'eyes' | 'lashes' | 'hair' | 'suit' | 'trim' | 'coat' | 'hat';

const VERTEX = /* glsl */ `#include <common>
varying vec3 vRest;`;

/** `vRest` is the place on the person at rest, in metres, so rain marks stay on the cloth when it moves. */
const FRAGMENT = /* glsl */ `#include <uv_pars_fragment>
varying vec3 vRest;
${NOISE}
vec3 gStrand = vec3(0.0);
vec3 gBent = vec3(0.0);
float gShift = 0.0;

/** The directions in which u and v of the picture grow on the surface, as seen by the camera. */
mat2x3 pictureWays(vec3 n) {
  vec3 q0 = dFdx(-vViewPosition);
  vec3 q1 = dFdy(-vViewPosition);
  vec2 st0 = dFdx(vMapUv);
  vec2 st1 = dFdy(vMapUv);
  vec3 a = cross(q1, n);
  vec3 b = cross(n, q0);
  // Worked out for the side that faces the camera, so inside out cloth is right as well.
  float way = dot(cross(q0, q1), n) < 0.0 ? -1.0 : 1.0;
  return mat2x3(normalize(way * (a * st0.x + b * st1.x) + 1e-7), normalize(way * (a * st0.y + b * st1.y) + 1e-7));
}

/** How large one unit of p is on the screen, in units for each dot. Fine detail must fade before it is smaller than a dot. */
float grain(vec2 p) {
  vec2 w = fwidth(p);
  return max(w.x, w.y);
}

/** Rain drops lying on a surface: the slope in x and y, and how much of a drop is here. Each square holds at most one. */
vec3 drops(vec2 p, float amount) {
  vec2 cell = floor(p);
  vec3 q = fract(vec3(cell.xyx) * vec3(0.1031, 0.103, 0.0973));
  q += dot(q, q.yzx + 33.33);
  vec3 r = fract((q.xxy + q.yzz) * q.zyx);
  if (r.x * 0.999 >= amount) return vec3(0.0);
  float size = mix(0.1, 0.36, r.z * r.z);
  vec2 d = (p - cell - mix(vec2(size), vec2(1.0 - size), r.xy)) / size;
  float far = dot(d, d);
  return vec3(-d * 0.65, 1.0) * smoothstep(1.0, 0.7, far);
}`;

/**
 * Rain on clothes: darker and shinier on shoulders and other upper sides, in runs below them, and at the hem.
 * `weave` adds the threads, `beads` is how readily drops stay on top instead of soaking in, `soak` is how dark wet cloth
 * gets, and `dry` is its roughness before the rain.
 */
const wetCloth = (weave: boolean, beads: number, soak: number, dry: string) => /* glsl */ `
  {
    roughnessFactor = ${dry};
    float up = inverseTransformDirection(normal, viewMatrix).y;
    float cloud = fbm(vRest.xz * 9.0 + vRest.y * 7.0);
    float run = fbm(vec2((vRest.x + vRest.z) * 26.0, vRest.y * 2.2));
    float wet = smoothstep(-0.25, 0.7, up + (cloud - 0.5) * 0.9);
    wet = max(wet, smoothstep(0.5, 0.66, run) * 0.7);
    wet = max(wet, smoothstep(0.42, 0.08, vRest.y + (cloud - 0.5) * 0.3) * 0.85);
    diffuseColor.rgb *= mix(1.0, ${soak.toFixed(2)}, wet);
    roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.52, wet);
    // Two metres of cloth fill the whole picture.
    vec2 q = vMapUv * 2.0 / 0.008;
    float seen = 1.0 - smoothstep(0.12, 0.3, grain(q));
    if (seen > 0.0) {
      vec2 slope = vec2(0.0);
      ${
        weave
          ? /* glsl */ `// A twill of threads 3 mm apart that climb to one side.
      vec2 t = vMapUv * 2.0 / 0.0021;
      float fine = 1.0 - smoothstep(0.24, 0.6, grain(t));
      float along = (t.x + t.y) * 3.1416;
      slope += cos(along) * 0.17 * fine;
      diffuseColor.rgb *= 1.0 + (sin(along) * 0.08 + (fbm(t * 0.35) - 0.5) * 0.4) * fine;`
          : ''
      }
      vec3 drop = drops(q, ${beads.toFixed(2)} * smoothstep(0.2, 0.75, wet)) * seen;
      slope = mix(slope, drop.xy, drop.z);
      roughnessFactor = mix(roughnessFactor, 0.09, drop.z);
      mat2x3 ways = pictureWays(normal);
      normal = normalize(normal - ways[0] * slope.x - ways[1] * slope.y);
    }
  }`;

const LOOKS: Record<Exclude<Part, 'lashes'>, string> = {
  coat: wetCloth(true, 0.5, 0.6, '0.8'),
  suit: wetCloth(true, 0.12, 0.68, '0.85'),
  hat: wetCloth(false, 0.3, 0.7, '0.9'),
  trim: wetCloth(false, 0.45, 0.85, 'roughnessFactor'),
  skin: /* glsl */ `
  {
    float away = length(vViewPosition);
    float cloud = fbm(vRest.xy * 38.0 + vRest.z * 21.0);
    float up = inverseTransformDirection(normal, viewMatrix).y;
    // Rain leaves a film that is thicker on the forehead, nose and cheeks.
    float film = smoothstep(0.25, 0.75, cloud * 0.7 + up * 0.35 + 0.18);
    roughnessFactor = mix(0.58, 0.36, film);
    float near = 1.0 - smoothstep(0.9, 3.0, away);
    if (near > 0.0) {
      vec2 p = vMapUv * 420.0;
      float fine = 1.0 - smoothstep(0.35, 1.2, grain(p));
      vec3 pores = vec3(fbm(p), fbm(p + vec2(0.12, 0.0)), fbm(p + vec2(0.0, 0.12)));
      vec2 slope = (pores.yz - pores.x) * 1.1 * fine;
      // The photograph's own light and dark stand in for wrinkles and lips.
      const vec3 GREY = vec3(0.333);
      float e = 0.0012;
      float here = dot(sampledDiffuseColor.rgb, GREY);
      slope += vec2(dot(texture2D(map, vMapUv + vec2(e, 0.0)).rgb, GREY) - here, dot(texture2D(map, vMapUv + vec2(0.0, e)).rgb, GREY) - here) * 1.1;
      roughnessFactor += (0.5 - pores.x) * 0.4 * fine;
      vec2 q = vMapUv * 75.0;
      vec3 drop = drops(q, 0.14 * film) * (1.0 - smoothstep(0.12, 0.3, grain(q)));
      slope = mix(slope * near, drop.xy, drop.z);
      roughnessFactor = mix(roughnessFactor, 0.08, drop.z);
      mat2x3 ways = pictureWays(normal);
      normal = normalize(normal - ways[0] * slope.x - ways[1] * slope.y);
    }
    roughnessFactor = clamp(roughnessFactor, 0.07, 1.0);
  }`,
  eyes: /* glsl */ `
    roughnessFactor = 0.05;`,
  hair: /* glsl */ `
  {
    // Strands run along v in the picture. This is that direction as seen by the camera.
    gStrand = pictureWays(normal)[1];
    float away = length(vViewPosition);
    float strand = fbm(vec2(vMapUv.x * 260.0, vMapUv.y * 9.0));
    float lock = fbm(vec2(vMapUv.x * 52.0, vMapUv.y * 3.0) + 11.0);
    gShift = (strand - 0.5) * 0.5 + (lock - 0.5) * 0.35;
    // Wet hair hangs together in darker locks.
    diffuseColor.rgb *= 0.5 + 0.75 * mix(0.5, strand, 1.0 - smoothstep(2.0, 6.0, away)) * (0.6 + 0.8 * lock);
    roughnessFactor = mix(0.3, 0.55, strand);
    vec3 eye = normalize(vViewPosition);
    gBent = normalize(mix(normal, normalize(eye - gStrand * dot(eye, gStrand) + 1e-5), 0.45) + gStrand * gShift * 0.6);
  }`,
};

const DIRECT = 'vec3 irradiance = dotNL * directLight.color;';
const DIFFUSE = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF';
const SHINE = 'reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;';
const SKY = 'getIBLRadiance( geometryViewDir, geometryNormal, material.roughness )';

/** Swaps a piece of three's own shader, and says so if a new version of three has changed it. */
function swap(text: string, from: string, to: string): string {
  if (!text.includes(from)) throw new Error(`three's shader no longer has: ${from}`);
  return text.replace(from, () => to);
}

/** Light goes into skin and comes out a little further on, red the furthest, so the edge of a shadow is soft and warm. */
const skinLights = () =>
  swap(
    ShaderChunk.lights_physical_pars_fragment,
    DIFFUSE,
    /* glsl */ `vec3 spread = vec3(0.42, 0.17, 0.1);
  vec3 through = clamp((dot(geometryNormal, directLight.direction) + spread) / ((1.0 + spread) * (1.0 + spread)), 0.0, 1.0);
  reflectedLight.directDiffuse += through * directLight.color * diffuseBRDF`,
  );

/** Light on hair makes a bright line across the strands and a softer one in the hair's own colour. */
const hairLights = () =>
  swap(
    ShaderChunk.lights_physical_pars_fragment,
    SHINE,
    /* glsl */ `vec3 middle = normalize(directLight.direction + geometryViewDir);
  float lean = dot(gStrand, middle);
  float first = lean + 0.06 + gShift * 0.35;
  float second = lean - 0.12 + gShift * 0.5;
  float reach = clamp(dot(geometryNormal, directLight.direction) * 0.75 + 0.25, 0.0, 1.0);
  reflectedLight.directSpecular += reach * directLight.color * (0.075 * pow(max(0.0, 1.0 - first * first), 70.0)
    + 0.5 * material.diffuseContribution * pow(max(0.0, 1.0 - second * second), 14.0));`,
  );

/** The bright sky as a small clear shape near the top of each eye. It follows the light of the scene. */
const EYE_SPARK = /* glsl */ `
  {
    vec3 seen = reflect(-geometryViewDir, normal);
    float spark = smoothstep(0.945, 0.975, dot(seen, normalize(vec3(-0.38, 0.62, 0.69))));
    spark += 0.3 * smoothstep(0.96, 0.99, dot(seen, normalize(vec3(0.5, 0.35, 0.79))));
    outgoingLight += spark * irradiance * 0.5;
  }
  #include <opaque_fragment>`;

/**
 * Adds rain, skin and hair to one material from a person's file. `eye` is the middle of the eye on the side of positive x.
 * Safe to call again for the same material.
 */
export function dressUp(material: MeshStandardMaterial, eye: Vector3): void {
  const part = material.name.split('_')[1] as Part;
  if (part === 'lashes' || material.userData.dressed) return;
  material.userData.dressed = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tNoise = getNoise();
    shader.vertexShader = shader.vertexShader.replace('#include <common>', VERTEX).replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    if (part === 'eyes') {
      shader.uniforms.uEye = { value: eye };
      // The clear front of an eye is round, though the coloured part behind it is flat.
      shader.vertexShader = shader.vertexShader
        .replace('void main() {', 'uniform vec3 uEye;\nvoid main() {')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(position - vec3(sign(position.x) * uEye.x, uEye.yz));');
    }
    let f = shader.fragmentShader
      .replace('#include <uv_pars_fragment>', () => FRAGMENT)
      .replace('#include <normal_fragment_maps>', () => `#include <normal_fragment_maps>${LOOKS[part]}`);
    if (part === 'skin') f = f.replace('#include <lights_physical_pars_fragment>', skinLights);
    if (part === 'eyes') f = f.replace('#include <opaque_fragment>', () => EYE_SPARK);
    if (part === 'hair') {
      f = f
        .replace('#include <lights_physical_pars_fragment>', hairLights)
        .replace('#include <lights_fragment_maps>', () => swap(ShaderChunk.lights_fragment_maps, SKY, 'getIBLRadiance( geometryViewDir, gBent, material.roughness )'));
    }
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => `person-${part}`;
}

/** Where the triangles of each version are in one shared list. */
export interface Versions {
  full: number;
  light: number;
}

type Numbers = BufferAttribute['array'];
type Attribute = BufferAttribute | InterleavedBufferAttribute;

/** One list after the other. Both come from the same file, so they are stored in the same way. */
function append(a: Attribute, b: Attribute): BufferAttribute {
  // Directions are stored in fours, with the last number unused.
  const [size, first, second] = a instanceof InterleavedBufferAttribute ? [a.data.stride, a.data.array, (b as InterleavedBufferAttribute).data.array] : [a.itemSize, a.array, b.array];
  const all = new (first.constructor as new (n: number) => Numbers)((a.count + b.count) * size);
  all.set(first.subarray(0, a.count * size));
  all.set(second.subarray(0, b.count * size), a.count * size);
  return new BufferAttribute(all, size, a.normalized);
}

/** Puts the light version behind the full one in the same shape, so a change between them only moves a start and a count. */
export function joinVersions(full: BufferGeometry, light: BufferGeometry): BufferGeometry {
  const joined = new BufferGeometry();
  for (const name of Object.keys(full.attributes)) joined.setAttribute(name, append(full.getAttribute(name), light.getAttribute(name)));
  const [i, j] = [full.index!, light.index!];
  const start = full.getAttribute('position').count;
  const total = start + light.getAttribute('position').count;
  const index = total > 65535 ? new Uint32Array(i.count + j.count) : new Uint16Array(i.count + j.count);
  index.set(i.array);
  for (let k = 0; k < j.count; k++) index[i.count + k] = j.getX(k) + start;
  joined.setIndex(new BufferAttribute(index, 1));
  joined.userData.versions = { full: i.count, light: j.count } satisfies Versions;
  return joined;
}
