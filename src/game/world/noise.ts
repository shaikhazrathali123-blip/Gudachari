import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from 'three';

/** Cloudy noise that repeats every 32 units, worked out once. Reading it is far cheaper than calculating it per pixel. */
function noiseTexture(): DataTexture {
  const size = 512;
  const cells = 32;
  const data = new Uint8Array(size * size);
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const total = new Float32Array(size * size);
  for (let octave = 0; octave < 4; octave++) {
    const n = cells << octave;
    const grid = Float32Array.from({ length: n * n }, random);
    const step = n / size;
    for (let y = 0; y < size; y++) {
      const v = y * step;
      const y0 = Math.floor(v);
      const fy = (v - y0) ** 2 * (3 - 2 * (v - y0));
      const row0 = y0 * n;
      const row1 = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const u = x * step;
        const x0 = Math.floor(u);
        const x1 = (x0 + 1) % n;
        const fx = (u - x0) ** 2 * (3 - 2 * (u - x0));
        const top = grid[row0 + x0]! * (1 - fx) + grid[row0 + x1]! * fx;
        const low = grid[row1 + x0]! * (1 - fx) + grid[row1 + x1]! * fx;
        total[y * size + x]! += (top * (1 - fy) + low * fy) * 0.5 ** (octave + 1);
      }
    }
  }
  for (let i = 0; i < total.length; i++) data[i] = Math.round(Math.min(1, total[i]!) * 255);
  const t = new DataTexture(data, size, size, RedFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Add this to the uniforms of every shader that uses NOISE. */
const noise = { value: null as DataTexture | null };
export function getNoise(): typeof noise {
  noise.value ??= noiseTexture();
  return noise;
}

/** Small shader helpers shared by the ground, water and sky. */
export const HASH = /* glsl */ `
  float hash21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
`;
export const NOISE = /* glsl */ `
  uniform sampler2D tNoise;
  float fbm(vec2 p) {
    return texture2D(tNoise, p / 32.0).r;
  }
`;
