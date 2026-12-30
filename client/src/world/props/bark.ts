import { lerp, smoothStep, TAU, valueNoise } from '../../../../shared/rng.ts';

/**
 * Depth of the cracks in the bark. The feet of the bee stand on the collision surface, over deeper cracks they would
 * hang in the air; the texture gives the rest of the depth.
 */
export const BARK_DEPTH = 0.7;

/** Width of a ridge of the bark around the trunk, at scale 1. */
const RIDGE_WIDTH = 13;

/** Depth of the bark at an angle, a height and a radius of a trunk. scale: size of the pattern. */
export const barkRelief =
  (seed: number, scale: number, depth: number) =>
  (angle: number, height: number, radius: number): number => {
    const turn = angle / TAU;
    const ridgeCount = Math.round((radius * TAU) / (RIDGE_WIDTH * scale));
    // the noise repeats after one turn, so that there is no seam
    const noiseAround = (noiseSeed: number, noiseHeight: number) => {
      const x = turn * ridgeCount;
      const ridge = Math.floor(x);
      const fraction = x - ridge;
      const blend = fraction * fraction * (3 - 2 * fraction);
      const wrap = (value: number) => ((value % ridgeCount) + ridgeCount) % ridgeCount;
      return lerp(
        valueNoise(wrap(ridge), noiseHeight, noiseSeed),
        valueNoise(wrap(ridge + 1), noiseHeight, noiseSeed),
        blend,
      );
    };
    const coarse = noiseAround(seed, height / (30 * scale));
    const fine = noiseAround(seed + 5, height / (11 * scale));
    const crack = 1 - Math.abs(coarse * 1.4 + fine * 0.6 - 1);
    return depth * smoothStep(0.55, 0.98, crack);
  };
