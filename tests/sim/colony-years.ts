// A colony in fast motion: only the cells, the virtual workers and the weather, without any bodies. A year takes about
// 0.2 seconds. Used by the test of the balance (tests/unit/colony.test.ts) and by years.ts.
import { UNSUITABLE } from '../../server/colony/cells.ts';
import { Colony } from '../../server/colony.ts';
import { Sky } from '../../server/weather.ts';
import { Cell } from '../../shared/comb.ts';
import { WINTER_S, YEAR_S } from '../../shared/constants.ts';
import { Rng } from '../../shared/rng.ts';
import { isWinter } from '../../shared/seasons.ts';

/** Epoch second at which the simulation begins: years start at second 7200 with winter, this is 600 s into spring. */
const START = 7200 + WINTER_S + 600;
const STEP_S = 2;
const SAMPLE_EVERY_S = 600;
/** A busy player feeds a larva in this time, without a pause. */
const SECONDS_PER_FEEDING = 3;
/** Larvae up to this level can be fed. */
const HUNGRY_LEVEL = 11;
/** Below this the stores count as empty: 20 full cells. */
const EMPTY_STORES = 300;

interface Options {
  /** players who do nothing but feed larvae */
  nurses?: number;
  /** called every ten minutes of the game */
  onSample?: (colony: Colony, sky: Sky, elapsed: number) => void;
}

/** What players do who nurse all the time: the hungriest larvae get food, and well-fed brood becomes more bees. */
function nurse(colony: Colony, feedings: number) {
  for (let i = 0; i < feedings; i++) {
    const cell = colony.pick(Cell.larva, 30, (larva) => {
      const level = colony.level(larva);
      return level <= HUNGRY_LEVEL ? -level : UNSUITABLE;
    });
    if (cell >= 0) colony.feed(cell);
  }
}

export function simulateYears(seed: number, years: number, { nurses = 0, onSample }: Options = {}) {
  const rng = new Rng(seed);
  const colony = new Colony(rng);
  const sky = new Sky(rng, START);
  const events: string[] = [];
  colony.onEvent = (event) => events.push(event);
  const populations: number[] = [];
  const stores: number[] = [];
  let emptySeconds = 0;
  for (let elapsed = 0; elapsed < years * YEAR_S; elapsed += STEP_S) {
    sky.step(STEP_S, START + elapsed);
    const { season } = sky.calendar;
    // the worst case: nobody ever clears the snow out of the entrance
    const snow = isWinter(season) ? 1 : 0;
    colony.step(STEP_S, { season, night: sky.night, rain: sky.rain, air: sky.temp, snow });
    colony.dirtySet.clear();
    if (nurses) nurse(colony, (nurses * STEP_S) / SECONDS_PER_FEEDING);
    const food = colony.honey + colony.nectar;
    if (food < EMPTY_STORES) emptySeconds += STEP_S;
    if (elapsed % SAMPLE_EVERY_S !== 0) continue;
    populations.push(colony.pop);
    stores.push(food);
    onSample?.(colony, sky, elapsed);
  }
  return {
    colony,
    events,
    /** how long there was nothing to eat */
    emptySeconds,
    minPopulation: Math.min(...populations),
    maxPopulation: Math.max(...populations),
    minFood: Math.min(...stores),
    maxFood: Math.max(...stores),
  };
}
