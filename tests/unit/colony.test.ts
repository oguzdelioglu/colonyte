// The economy of the colony: it must neither collapse nor grow without limit in 10 game years with virtual workers only,
// and the work of many players must not ruin it.
// LOG=1 [SEED=1] [YEARS=2] [NURSES=0] node tests/unit/colony.test.ts prints the course of the years instead.

import assert from 'node:assert/strict';
import test from 'node:test';
import { UNSUITABLE } from '../../server/colony/cells.ts';
import { Colony } from '../../server/colony.ts';
import { Sky } from '../../server/weather.ts';
import { Cell } from '../../shared/comb.ts';
import { WINTER_S, YEAR_S } from '../../shared/constants.ts';
import { Rng } from '../../shared/rng.ts';

/** Epoch second at which the simulation begins: years start at second 7200 with winter, this is 600 s into spring. */
const START = 7200 + WINTER_S + 600;
const STEP_S = 2;
const SAMPLE_EVERY_S = 600;
const LOG_EVERY_S = 1200;
/** Levels of a full cell. */
const CELL_LEVELS = 15;
const inFullCells = (levels: number) => Math.round(levels / CELL_LEVELS);
/** A busy player feeds a larva in this time, without a pause. */
const SECONDS_PER_FEEDING = 3;
/** Larvae up to this level can be fed. */
const HUNGRY_LEVEL = 11;

function logState(colony: Colony, sky: Sky) {
  console.log(
    sky.calendar.season.toFixed(2),
    `population ${Math.round(colony.pop)}`,
    `honey ${inFullCells(colony.honey)}`,
    `nectar ${inFullCells(colony.nectar)}`,
    `pollen ${inFullCells(colony.pollen)}`,
    `brood ${colony.brood}`,
    `empty ${colony.count[Cell.clean]}`,
    `dirty ${colony.count[Cell.dirty]}`,
    `built ${colony.built}`,
    `hive ${colony.temp.toFixed(1)}°C`,
    `air ${sky.temp.toFixed(0)}°C`,
  );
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

function simulate(seed: number, years: number, { log = false, nurses = 0 } = {}) {
  const rng = new Rng(seed);
  const colony = new Colony(rng);
  const sky = new Sky(rng, START);
  const events: string[] = [];
  colony.onEvent = (event) => events.push(event);
  const populations: number[] = [];
  const stores: number[] = [];
  for (let elapsed = 0; elapsed < years * YEAR_S; elapsed += STEP_S) {
    sky.step(STEP_S, START + elapsed);
    colony.step(STEP_S, { season: sky.calendar.season, night: sky.night, rain: sky.rain, air: sky.temp });
    colony.dirtySet.clear();
    if (nurses) nurse(colony, (nurses * STEP_S) / SECONDS_PER_FEEDING);
    if (elapsed % SAMPLE_EVERY_S !== 0) continue;
    populations.push(colony.pop);
    stores.push(colony.honey + colony.nectar);
    if (log && elapsed % LOG_EVERY_S === 0) logState(colony, sky);
  }
  return {
    colony,
    events,
    minPopulation: Math.min(...populations),
    maxPopulation: Math.max(...populations),
    minHoney: Math.min(...stores),
    maxHoney: Math.max(...stores),
  };
}

if (process.env.LOG) {
  const result = simulate(Number(process.env.SEED ?? 1), Number(process.env.YEARS ?? 2), {
    log: true,
    nurses: Number(process.env.NURSES ?? 0),
  });
  console.log(
    result.events,
    `population ${Math.round(result.minPopulation)} to ${Math.round(result.maxPopulation)}`,
    `honey ${inFullCells(result.minHoney)} to ${inFullCells(result.maxHoney)}`,
  );
} else {
  test('the counters stay in step with the cells', () => {
    const { colony } = simulate(5, 0.3);
    const counts = new Array(16).fill(0);
    const levels = new Array(16).fill(0);
    for (const cell of colony.cells) {
      const type = cell & 15;
      counts[type]++;
      levels[type] += cell >> 4;
    }
    for (let type = 0; type < 16; type++) {
      assert.equal(colony.count[type], counts[type]);
      assert.equal(Math.round(colony.levelSum[type]!), levels[type]);
    }
  });

  for (const seed of [1, 2, 3])
    test(`stays in balance for 10 years (seed ${seed})`, () => {
      const { events, minPopulation, maxPopulation, minHoney } = simulate(seed, 10);
      assert.ok(!events.includes('collapse'), 'the colony collapsed');
      assert.ok(minPopulation > 500, `lowest population ${minPopulation}`);
      assert.ok(maxPopulation < 9000, `highest population ${maxPopulation}`);
      assert.ok(minHoney > 1500, `lowest honey ${minHoney}`);
    });

  for (const nurses of [6, 40])
    test(`${nurses} players who do nothing but nurse do not starve the colony in three winters`, () => {
      for (const seed of [1, 5]) {
        const { events, minHoney } = simulate(seed, 3, { nurses });
        assert.ok(!events.includes('collapse'), `seed ${seed}: the colony collapsed`);
        assert.ok(minHoney > 8000, `seed ${seed}: lowest honey ${minHoney}`);
      }
    });

  test('saving and loading gives the same state', () => {
    const { colony } = simulate(9, 0.2);
    const saved = JSON.parse(JSON.stringify(colony.save()));
    const restored = new Colony(new Rng(1));
    restored.load(saved);
    assert.deepEqual([...restored.cells], [...colony.cells]);
    assert.equal(restored.honey, colony.honey);
    assert.ok(Math.abs(restored.pop - colony.pop) < 1e-9);
  });
}
