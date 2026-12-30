// The ground: a grid of heights with hills, level places for the nests and the garden, the bed of the pond and a rising edge.
import { clamp, lerp, smoothStep, valueNoise } from '../rng.ts';
import { GARDEN, HIVE, NEST, POND } from './landmarks.ts';

/** Points of the grid per axis, their distance, and half the length of the grid. */
export const HEIGHTMAP_SIZE = 512;
export const HEIGHTMAP_STEP = 8;
export const HEIGHTMAP_HALF = 2048;

/** Height of the shore above the water. */
const SHORE_HEIGHT = 5;
/** From this distance to the middle (on one axis) the ground rises to a wall around the world. */
const EDGE_START = 1720;
const EDGE_HEIGHT = 120;

/** Places with level ground: flat up to the inner radius, natural from the outer radius. */
const LEVEL_PLACES = [
  { x: HIVE.x, z: HIVE.z, inner: 80, outer: 240 },
  { x: NEST.x, z: NEST.z, inner: 90, outer: 220 },
  { x: GARDEN.x, z: GARDEN.z, inner: 230, outer: 420 },
] as const;

/** Hills from four layers of noise. */
const hills = (x: number, z: number, seed: number) =>
  34 +
  58 * (valueNoise(x / 940 + 3.7, z / 940 + 1.3, seed) - 0.5) +
  20 * (valueNoise(x / 330, z / 330, seed + 1) - 0.5) +
  7 * (valueNoise(x / 120, z / 120, seed + 2) - 0.5) +
  2.4 * (valueNoise(x / 46, z / 46, seed + 3) - 0.5);

/** Distance from the middle of the pond, where 1 is its uneven shore. */
function pondDistance(x: number, z: number): number {
  const dx = x - POND.x;
  const dz = z - POND.z;
  const angle = Math.atan2(dz, dx);
  const shoreRadius = POND.r * (1 + 0.1 * Math.sin(angle * 3 + 1) + 0.06 * Math.sin(angle * 5 + 2.2));
  return Math.hypot(dx, dz) / shoreRadius;
}

/** Lowers the ground to the shore and digs the bed of the pond. */
function digPond(ground: number, distance: number): number {
  if (distance >= 2) return ground;
  const shore = POND.level + SHORE_HEIGHT;
  const banked = lerp(shore, ground, smoothStep(1.02, 1.9, distance));
  if (distance >= 1.04) return banked;
  return Math.min(banked, shore - (POND.depth + SHORE_HEIGHT) * (1 - smoothStep(0.12, 1.04, distance)));
}

/** Heights of all points of the grid, row by row from north to south. */
export function bakeHeights(seed: number) {
  const heights = new Float32Array(HEIGHTMAP_SIZE * HEIGHTMAP_SIZE);
  const levels = LEVEL_PLACES.map((place) => ({ ...place, height: hills(place.x, place.z, seed) }));
  for (let row = 0; row < HEIGHTMAP_SIZE; row++) {
    for (let column = 0; column < HEIGHTMAP_SIZE; column++) {
      const x = column * HEIGHTMAP_STEP - HEIGHTMAP_HALF;
      const z = row * HEIGHTMAP_STEP - HEIGHTMAP_HALF;
      let height = hills(x, z, seed);
      for (const place of levels) {
        const natural = smoothStep(place.inner, place.outer, Math.hypot(x - place.x, z - place.z));
        height = lerp(place.height, height, natural);
      }
      height = digPond(height, pondDistance(x, z));
      height += smoothStep(EDGE_START, HEIGHTMAP_HALF, Math.max(Math.abs(x), Math.abs(z))) * EDGE_HEIGHT;
      heights[row * HEIGHTMAP_SIZE + column] = height;
    }
  }
  return heights;
}

/** Weighted sum of four neighbouring points of a row. */
const blendRow = (heights: Float32Array, first: number, w0: number, w1: number, w2: number, w3: number) =>
  heights[first]! * w0 + heights[first + 1]! * w1 + heights[first + 2]! * w2 + heights[first + 3]! * w3;

/**
 * Height of the ground, smoothed by a cubic B-spline.
 * @param out if given, receives [height, normal x, normal y, normal z]
 */
export function sampleHeight(heights: Float32Array, x: number, z: number, out?: number[]): number {
  const column = clamp((x + HEIGHTMAP_HALF) / HEIGHTMAP_STEP, 1, HEIGHTMAP_SIZE - 3);
  const row = clamp((z + HEIGHTMAP_HALF) / HEIGHTMAP_STEP, 1, HEIGHTMAP_SIZE - 3);
  const i = Math.floor(column);
  const j = Math.floor(row);
  const u = column - i;
  const v = row - j;
  // Weights of the four columns (wx) and of the four rows (wz).
  const wx0 = ((1 - u) * (1 - u) * (1 - u)) / 6;
  const wx3 = (u * u * u) / 6;
  const wx1 = (3 * u * u * u - 6 * u * u + 4) / 6;
  const wx2 = 1 - wx0 - wx1 - wx3;
  const wz0 = ((1 - v) * (1 - v) * (1 - v)) / 6;
  const wz3 = (v * v * v) / 6;
  const wz1 = (3 * v * v * v - 6 * v * v + 4) / 6;
  const wz2 = 1 - wz0 - wz1 - wz3;
  const row0 = (j - 1) * HEIGHTMAP_SIZE + i - 1;
  const row1 = row0 + HEIGHTMAP_SIZE;
  const row2 = row0 + 2 * HEIGHTMAP_SIZE;
  const row3 = row0 + 3 * HEIGHTMAP_SIZE;
  const h0 = blendRow(heights, row0, wx0, wx1, wx2, wx3);
  const h1 = blendRow(heights, row1, wx0, wx1, wx2, wx3);
  const h2 = blendRow(heights, row2, wx0, wx1, wx2, wx3);
  const h3 = blendRow(heights, row3, wx0, wx1, wx2, wx3);
  const height = h0 * wz0 + h1 * wz1 + h2 * wz2 + h3 * wz3;
  if (!out) return height;

  // Derivatives of the weights.
  const dx0 = -((1 - u) * (1 - u)) / 2;
  const dx3 = (u * u) / 2;
  const dx1 = (3 * u * u - 4 * u) / 2;
  const dx2 = -dx0 - dx1 - dx3;
  const dz0 = -((1 - v) * (1 - v)) / 2;
  const dz3 = (v * v) / 2;
  const dz1 = (3 * v * v - 4 * v) / 2;
  const dz2 = -dz0 - dz1 - dz3;
  const slopeX =
    (blendRow(heights, row0, dx0, dx1, dx2, dx3) * wz0 +
      blendRow(heights, row1, dx0, dx1, dx2, dx3) * wz1 +
      blendRow(heights, row2, dx0, dx1, dx2, dx3) * wz2 +
      blendRow(heights, row3, dx0, dx1, dx2, dx3) * wz3) /
    HEIGHTMAP_STEP;
  const slopeZ = (h0 * dz0 + h1 * dz1 + h2 * dz2 + h3 * dz3) / HEIGHTMAP_STEP;
  const scale = 1 / Math.sqrt(slopeX * slopeX + slopeZ * slopeZ + 1);
  out[0] = height;
  out[1] = -slopeX * scale;
  out[2] = scale;
  out[3] = -slopeZ * scale;
  return height;
}
