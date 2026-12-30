// The hairs of a body: grows them on its surface and collects them as one list of instances.
import type { Geo } from '../../engine/geo.ts';
import { type Color, V3 } from '../../engine/math.ts';

/** [bone A, bone B, weight of B] */
export type Skin = [number, number, number];
/** One bone for everything, or a function of position and vertex number. */
export type SkinFn = number | ((v: V3, i: number) => Skin);

/** Looks of one hair. */
export interface HairSpec {
  /** length */
  l: number;
  /** width */
  w: number;
  /** colour */
  c: Color;
  /** direction in which the hair is combed */
  comb?: V3;
  curl?: number;
  /** random part of the direction */
  j?: number;
}

export interface HairData {
  count: number;
  /** HAIR_STRIDE numbers per hair: position 3, normal 3, direction 3, bend 3, colour 3, shape 4 */
  a: Float32Array;
  /** per hair: bone A, bone B, weight of B (0..255), unused */
  skin: Uint8Array;
}
export const HAIR_STRIDE = 19;
const SKIN_STRIDE = 4;

const DEFAULT_JITTER = 0.35;
const DEFAULT_CURL = 0.6;
/** A hair that lies flatter than this (cosine to the normal) is raised a little. */
const FLATTEST = 0.12;

/** Sums of the triangle areas, so that a random number can pick a triangle by its area. */
function cumulativeAreas(geo: Geo): { sums: Float32Array; total: number } {
  const { positions, indices } = geo;
  const triangles = indices.length / 3;
  const sums = new Float32Array(triangles);
  let total = 0;
  const a = new V3();
  const b = new V3();
  const c = new V3();
  for (let i = 0; i < triangles; i++) {
    a.from(positions, indices[i * 3]!);
    b.from(positions, indices[i * 3 + 1]!).sub(a);
    c.from(positions, indices[i * 3 + 2]!).sub(a);
    total += b.cross(c).length();
    sums[i] = total;
  }
  return { sums, total };
}

/** Index of the first sum that is not below `value`. */
function findTriangle(sums: Float32Array, value: number): number {
  let low = 0;
  let high = sums.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sums[middle]! < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** A mixed order with its own fixed seed. */
function shuffledOrder(count: number): Uint32Array {
  const order = new Uint32Array(count);
  for (let i = 0; i < count; i++) order[i] = i;
  let seed = 12345;
  for (let i = count - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    const other = seed % (i + 1);
    const moved = order[i]!;
    order[i] = order[other]!;
    order[other] = moved;
  }
  return order;
}

/** Collects the hairs of all parts of a body. */
export class HairList {
  private values: number[] = [];
  private skins: number[] = [];
  private rnd: () => number;

  constructor(rnd: () => number) {
    this.rnd = rnd;
  }

  /**
   * Spreads `count` hairs evenly over a surface. `specify` gives the looks of a hair at a position, or null for none.
   * The order of the random numbers is the same as in the original scene.
   */
  grow(geo: Geo, count: number, offset: V3, skin: SkinFn, specify: (p: V3, n: V3) => HairSpec | null) {
    const { positions, normalData, indices } = geo;
    const rnd = this.rnd;
    const { sums, total } = cumulativeAreas(geo);
    const corner = new V3();
    const position = new V3();
    const normal = new V3();
    const direction = new V3();
    const bend = new V3();
    for (let k = 0; k < count; k++) {
      const firstCorner = findTriangle(sums, rnd() * total) * 3;
      // random point in the triangle
      let u = rnd();
      let v = rnd();
      if (u + v > 1) {
        u = 1 - u;
        v = 1 - v;
      }
      const weights = [1 - u - v, u, v];
      position.set(0, 0, 0);
      normal.set(0, 0, 0);
      for (let i = 0; i < 3; i++) {
        const vertex = indices[firstCorner + i]!;
        position.addScaled(corner.from(positions, vertex), weights[i]!);
        normal.addScaled(corner.from(normalData, vertex), weights[i]!);
      }
      normal.normalize();

      const spec = specify(position, normal);
      if (!spec) continue;

      const jitter = spec.j ?? DEFAULT_JITTER;
      direction.copy(normal);
      if (spec.comb) direction.add(spec.comb);
      direction.x += (rnd() - 0.5) * 2 * jitter;
      direction.y += (rnd() - 0.5) * 2 * jitter;
      direction.z += (rnd() - 0.5) * 2 * jitter;
      direction.normalize();
      if (direction.dot(normal) < FLATTEST) direction.addScaled(normal, 0.3).normalize();
      bend.set(rnd() - 0.5, rnd() - 0.62, rnd() - 0.5);
      if (spec.comb) bend.addScaled(spec.comb, 0.6);

      const [boneA, boneB, weight] = typeof skin === 'number' ? [skin, skin, 0] : skin(position, indices[firstCorner]!);
      this.values.push(
        position.x + offset.x,
        position.y + offset.y,
        position.z + offset.z,
        ...normal.arr(),
        ...direction.arr(),
        ...bend.arr(),
        ...spec.c.arr(),
        spec.l * (0.6 + 0.6 * rnd()),
        spec.w,
        spec.curl ?? DEFAULT_CURL,
        rnd(),
      );
      this.skins.push(boneA, boneB, Math.round(weight * 255), 0);
    }
  }

  /** Packs the list. It is mixed for the levels of detail: the first K hairs always cover the whole body evenly. */
  pack(): HairData | null {
    if (!this.values.length) return null;
    const count = this.values.length / HAIR_STRIDE;
    const order = shuffledOrder(count);
    const a = new Float32Array(count * HAIR_STRIDE);
    const skin = new Uint8Array(count * SKIN_STRIDE);
    for (let i = 0; i < count; i++) {
      const source = order[i]!;
      for (let k = 0; k < HAIR_STRIDE; k++) a[i * HAIR_STRIDE + k] = this.values[source * HAIR_STRIDE + k]!;
      for (let k = 0; k < SKIN_STRIDE; k++) skin[i * SKIN_STRIDE + k] = this.skins[source * SKIN_STRIDE + k]!;
    }
    return { count, a, skin };
  }
}
