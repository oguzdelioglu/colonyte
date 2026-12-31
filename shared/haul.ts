// The bonus of a flight: every new flower raises it, and it is paid when the load is delivered. Whoever is wounded on the
// way loses it. Each further flower is worth more than the one before, so the question is when to turn back.

/** From this many flowers on there is a bonus. */
export const HAUL_FROM = 3;
/** More flowers than this do not raise it any further. */
export const HAUL_FULL = 15;
const XP_PER_SQUARE = 0.06;

/** Experience as a forager that a delivery after this many different flowers is worth. */
export function haulXp(flowers: number): number {
  return flowers < HAUL_FROM ? 0 : XP_PER_SQUARE * Math.min(flowers, HAUL_FULL) ** 2;
}
