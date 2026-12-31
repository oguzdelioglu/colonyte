// How long somebody has played, over all lives.
import type { Profile } from '../persist.ts';
import { pointsOf, talliesOf } from '../ranking.ts';

/** What players usually collect in an hour: a guess for accounts from the time when nobody counted. */
const USUAL_POINTS_PER_HOUR = 2245;

/** Seconds in the game. */
export function playedSeconds(profile: Profile): number {
  profile.meta.time ??= Math.round((pointsOf(talliesOf(profile).all) / USUAL_POINTS_PER_HOUR) * 3600);
  return profile.meta.time;
}

/** Counts one more second and returns the sum. */
export function countSecond(profile: Profile): number {
  profile.meta.time = playedSeconds(profile) + 1;
  return profile.meta.time;
}
