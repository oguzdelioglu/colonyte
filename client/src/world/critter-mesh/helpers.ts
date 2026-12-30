// Helpers that the animals share.
import { lerp } from '../../../../shared/rng.ts';
import type { Leg, Paint, Point, RGB, Rig } from './types.ts';

/** Sign of z on the right and on the left side. Bones in pairs have the same order. */
export const SIDES = [1, -1] as const;

/** Point on the right side and its mirror image on the left. */
export const mirrored = ([x, y, z]: Point): [Point, Point] => [
  [x, y, z],
  [x, y, -z],
];

export const mix3 = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Colour multiplied by `brightness`, with a roughness. */
export const shaded = (color: RGB, brightness: number, roughness: number): Paint => [
  color[0] * brightness,
  color[1] * brightness,
  color[2] * brightness,
  roughness,
];

/** Three-segment legs on both sides; `rows` holds x of the hip, direction and size of each pair. */
export function legPairs(
  rows: readonly (readonly [number, number, number])[],
  hipY: number,
  hipZ: number,
  lengths: Point,
) {
  const legs: Leg[] = [];
  for (const side of SIDES)
    for (const [x, direction, size] of rows)
      legs.push({
        hip: [x, hipY, side * hipZ],
        dir: direction * side,
        len: [lengths[0] * size, lengths[1] * size, lengths[2] * size],
      });
  return legs;
}

/** Fills up a rig to `count` bones; the additional ones hang on the body and get their place from the pose. */
export function completeRig(pivot: Point[], parent: number[], count: number): Rig {
  while (pivot.length < count) {
    pivot.push([0, 0, 0]);
    parent.push(0);
  }
  return { pivot, parent };
}
