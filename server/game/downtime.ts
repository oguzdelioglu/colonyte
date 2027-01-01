// The time in which no server ran. The colony lives through it before anybody comes back: whoever left it in summer
// must not find the brood of summer in the snow.

import { YEAR_S } from '../../shared/constants.ts';
import { Rng } from '../../shared/rng.ts';
import type { Colony } from '../colony.ts';
import { Sky } from '../weather.ts';

/** Coarser than in the running game, so that a whole year takes only a fraction of a second. */
const STEP_SECONDS = 4;
/** Of a longer time only the last year is lived: by then the colony has found its balance again. */
const LONGEST_SECONDS = YEAR_S;

/** @param from and `to`: times of the calendar, in seconds since 1970 */
export function liveThrough(colony: Colony, from: number, to: number) {
  const start = Math.max(from, to - LONGEST_SECONDS);
  const sky = new Sky(new Rng(Math.floor(start)), start);
  for (let now = start + STEP_SECONDS; now <= to; now += STEP_SECONDS) {
    sky.step(STEP_SECONDS, now);
    colony.step(STEP_SECONDS, { season: sky.calendar.season, night: sky.night, rain: sky.rain, air: sky.temp });
  }
  colony.dirtySet.clear();
}
