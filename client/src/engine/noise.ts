// The sine noise of the original bee scene. It only shapes the looks: results may differ between browsers.
import { lerp } from './math.ts';

/** Pseudo-random value 0..1 of a lattice point. */
export const latticeNoise = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Smooth value noise, 0..1. */
export const noise = (x: number, y: number, z: number) => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  let f = x - i;
  let g = y - j;
  let h = z - k;
  f = f * f * (3 - 2 * f);
  g = g * g * (3 - 2 * g);
  h = h * h * (3 - 2 * h);
  const front = lerp(
    lerp(latticeNoise(i, j, k), latticeNoise(i + 1, j, k), f),
    lerp(latticeNoise(i, j + 1, k), latticeNoise(i + 1, j + 1, k), f),
    g,
  );
  const back = lerp(
    lerp(latticeNoise(i, j, k + 1), latticeNoise(i + 1, j, k + 1), f),
    lerp(latticeNoise(i, j + 1, k + 1), latticeNoise(i + 1, j + 1, k + 1), f),
    g,
  );
  return lerp(front, back, h);
};

/** Four octaves of noise. */
export const fbm = (x: number, y: number, z: number) =>
  0.5 * noise(x, y, z) +
  0.25 * noise(x * 2.1, y * 2.1, z * 2.1) +
  0.125 * noise(x * 4.3, y * 4.3, z * 4.3) +
  0.0625 * noise(x * 8.7, y * 8.7, z * 8.7);
