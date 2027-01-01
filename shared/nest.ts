// The nest of the hornets through the year. A young queen founds it in spring, prey makes it grow storey by storey, and
// the frost at the end of autumn is the end of it.

/** Seasons (0..4) in which it is founded, in which the first and the last worker hatch, and in which the frost comes. */
export const NEST_YEAR = { founded: 0.35, firstWorker: 0.5, lastWorker: 2.8, end: 2.9 } as const;

/** So much prey stands behind each storey. */
export const STOREYS = [0, 4, 20, 60, 120] as const;
/** The prey of a player counts as much as this many of a bot. */
export const PLAYER_PREY = 3;
/** Experience for everyone who has brought prey since the last storey, when the next one is finished. */
export const STOREY_XP = 15;
/** Seconds until another worker takes the place of a fallen one: in the smallest nest and in the largest. */
export const HATCHING_SECONDS = [240, 120] as const;

/** Storeys of a nest with this much prey behind it. */
export const storeyOf = (prey: number) => STOREYS.findLastIndex((needed) => prey >= needed) + 1;

/** 0..1: how much of the next storey is finished; 1 when there is no other one. */
export function nextStorey(prey: number): number {
  const storey = storeyOf(prey);
  const next = STOREYS[storey];
  if (next === undefined) return 1;
  const last = STOREYS[storey - 1] ?? 0;
  return (prey - last) / (next - last);
}

/** How much juice the larvae of the storeys give at most. */
export const juiceOf = (storey: number) => 80 + 40 * storey;
