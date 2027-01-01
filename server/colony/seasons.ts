// How the life of the colony follows the year. Season axis: 0 spring, 1 summer, 2 autumn, 3 winter, 4 = 0.
import { lerp } from '../../shared/rng.ts';

/** Points of a curve: [season, value]. */
export type SeasonCurve = [number, number][];

/** Wealth of flowers. */
export const BLOOM: SeasonCurve = [
  [0, 0.3],
  [0.45, 0.95],
  [1, 1],
  [1.7, 0.75],
  [2.1, 0.5],
  [2.7, 0.12],
  [2.95, 0],
  [3.8, 0],
  [4, 0.3],
];

/** Pace at which the queen lays eggs: most of all in spring, when the colony grows. */
export const EGG_LAYING: SeasonCurve = [
  [0, 0.6],
  [0.25, 1.3],
  [0.9, 1.45],
  [1.4, 1.05],
  [1.9, 0.65],
  [2.4, 0.25],
  [2.75, 0],
  [3.3, 0],
  [3.7, 0.25],
  [4, 0.6],
];

/** Edge of the brood nest (see nestZone): it grows in spring and draws together before the winter. */
export const BROOD_NEST: SeasonCurve = [
  [0, 0.9],
  [0.35, 1.15],
  [1.2, 1.15],
  [2, 0.92],
  [2.7, 0.7],
  [3.6, 0.7],
  [4, 0.9],
];

/** Share of the population that dies per second: 1 / lifetime (s). Winter bees live longest. */
export const MORTALITY: SeasonCurve = [
  [0, 1 / 5000],
  [0.6, 1 / 3000],
  [1.8, 1 / 2600],
  [2.4, 1 / 3600],
  [3, 1 / 8000],
  [3.8, 1 / 8000],
  [4, 1 / 5000],
];

export function valueInSeason(curve: SeasonCurve, season: number): number {
  for (let i = 1; i < curve.length; i++) {
    const [end, endValue] = curve[i]!;
    if (season > end) continue;
    const [start, startValue] = curve[i - 1]!;
    return lerp(startValue, endValue, (season - start) / (end - start));
  }
  return curve[curve.length - 1]![1];
}
