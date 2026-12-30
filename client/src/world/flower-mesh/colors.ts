import { lerp } from '../../../../shared/rng.ts';

/** Linear colour. */
export type RGB = readonly [number, number, number];

export const GREEN: RGB = [0.075, 0.125, 0.026];

export const mixColors = (a: RGB, b: RGB, t: number): RGB => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

export const scaleColor = (color: RGB, factor: number): RGB => [
  color[0] * factor,
  color[1] * factor,
  color[2] * factor,
];
