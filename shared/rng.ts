// Randomness from integer hashes: the same result in every browser and on the server. Also the small number helpers.

/** Range of a 32-bit unsigned integer. */
const UINT32_RANGE = 4294967296;

/** 32-bit hash of up to three whole numbers and a seed. */
export const hash = (x: number, y = 0, z = 0, seed = 0): number => {
  let h =
    Math.imul(x | 0, 0x9e3779b1) ^
    Math.imul(y | 0, 0x85ebca77) ^
    Math.imul(z | 0, 0xc2b2ae3d) ^
    Math.imul((seed | 0) + 1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
};
/** The hash as a number in 0..1. */
export const rand = (x: number, y = 0, z = 0, seed = 0) => hash(x, y, z, seed) / UINT32_RANGE;

/** Repeatable sequence of random numbers (mulberry32). */
export class Rng {
  /** State of the generator. */
  state: number;
  constructor(seed: number) {
    this.state = seed >>> 0;
  }
  /** Next number in 0..1, without 1. */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / UINT32_RANGE;
  }
  range(from: number, to: number) {
    return from + (to - from) * this.next();
  }
  /** Whole number from 0 to count - 1. */
  int(count: number) {
    return Math.floor(this.next() * count);
  }
  pick<T>(list: readonly T[]): T {
    return list[this.int(list.length)]!;
  }
  chance(probability: number) {
    return this.next() < probability;
  }
}

/** Smooth step of fifth degree. */
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Value noise, 0..1. */
export function valueNoise(x: number, z: number, seed = 0): number {
  const column = Math.floor(x);
  const row = Math.floor(z);
  const u = fade(x - column);
  const v = fade(z - row);
  const a = rand(column, row, 0, seed);
  const b = rand(column + 1, row, 0, seed);
  const c = rand(column, row + 1, 0, seed);
  const d = rand(column + 1, row + 1, 0, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, min = 0, max = 1) => {
  if (x < min) return min;
  if (x > max) return max;
  return x;
};
/** Smooth step from 0 at `from` to 1 at `to`. */
export const smoothStep = (from: number, to: number, x: number) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2;
/** The same angle in -π..π. */
export const wrapPi = (angle: number) => {
  const turned = (angle + Math.PI) % TAU;
  return (turned < 0 ? turned + TAU : turned) - Math.PI;
};
