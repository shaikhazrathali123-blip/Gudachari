import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping } from 'three';

const SIZE = 256;
const WAVES = 48;
/** Higher makes the tops of the waves sharper. */
const SHARP = 1.3;

/**
 * A repeating patch of wind waves, worked out once. Red and green hold the slope (0.5 is flat) and blue the height.
 * One reading gives the slope of many waves at once, and far waves smooth themselves out through the mipmaps.
 */
export function waveTexture(): DataTexture {
  let seed = 23;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const height = new Float32Array(SIZE);
  const slope = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    const a = (i / SIZE) * Math.PI * 2;
    height[i] = Math.exp(SHARP * (Math.sin(a) - 1));
    slope[i] = SHARP * Math.cos(a) * height[i]!;
  }
  const sums = [new Float32Array(SIZE * SIZE), new Float32Array(SIZE * SIZE), new Float32Array(SIZE * SIZE)] as const;
  for (let n = 0; n < WAVES; n++) {
    // Whole numbers of waves across the patch, so its edges meet. Most run with the wind.
    const count = 2 + 24 * (n / WAVES) ** 1.5;
    const turn = 0.6 + (random() + random() - 1) * 1.7;
    const kx = Math.round(Math.cos(turn) * count);
    const ky = Math.round(Math.sin(turn) * count);
    const k = Math.hypot(kx, ky) || 1;
    const steep = k ** -0.35;
    const start = Math.floor(random() * SIZE);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const at = (kx * x + ky * y + start) & (SIZE - 1);
        const i = y * SIZE + x;
        sums[0][i]! += (slope[at]! * steep * kx) / k;
        sums[1][i]! += (slope[at]! * steep * ky) / k;
        sums[2][i]! += (height[at]! * steep) / k;
      }
    }
  }
  let steepest = 0;
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < SIZE * SIZE; i++) {
    steepest = Math.max(steepest, Math.abs(sums[0][i]!), Math.abs(sums[1][i]!));
    low = Math.min(low, sums[2][i]!);
    high = Math.max(high, sums[2][i]!);
  }
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < SIZE * SIZE; i++) {
    data[i * 4] = Math.round(127.5 + (sums[0][i]! / steepest) * 127.5);
    data[i * 4 + 1] = Math.round(127.5 + (sums[1][i]! / steepest) * 127.5);
    data[i * 4 + 2] = Math.round(((sums[2][i]! - low) / (high - low)) * 255);
    data[i * 4 + 3] = 255;
  }
  const t = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
