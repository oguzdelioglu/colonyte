// How the life of the colony follows the year. Season axis: 0 spring, 1 summer, 2 autumn, 3 winter, 4 = 0.
import { lerp } from '../../shared/rng.ts';

/** Points of a curve: [season, value]. */
type SeasonCurve = [number, number][];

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

/** Pace at which the queen lays eggs. */
export const EGG_LAYING: SeasonCurve = [
  [0, 0.35],
  [0.4, 1],
  [1.3, 1],
  [1.9, 0.6],
  [2.4, 0.2],
  [2.75, 0],
  [3.7, 0],
  [4, 0.35],
];

/** Share of the population that dies per second: 1 / lifetime (s). Winter bees live longest. */
export const MORTALITY: SeasonCurve = [
  [0, 1 / 3600],
  [0.6, 1 / 2700],
  [1.8, 1 / 2700],
  [2.4, 1 / 6000],
  [3, 1 / 13000],
  [3.8, 1 / 9000],
  [4, 1 / 3600],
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
