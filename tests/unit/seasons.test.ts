// The year: the temperature changes slowly, and the colony lives on while the server is off.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Colony } from '../../server/colony.ts';
import { Game } from '../../server/game.ts';
import { Store } from '../../server/persist.ts';
import { Sky } from '../../server/weather.ts';
import { YEAR_S } from '../../shared/constants.ts';
import { Rng } from '../../shared/rng.ts';
import { airTemp, calendar } from '../../shared/seasons.ts';
import { epochFor } from './helpers.ts';

const NOON = 0.5;
const STEP_S = 30;
/** More than this within half a minute would be a jump, °C. */
const MAX_CHANGE = 0.6;
const HOUR_S = 3600;
/** The colony of a running game takes three steps a second. */
const COLONY_STEP_S = 1 / 3;
/** The weather of the two worlds differs, so their colonies may differ by this share, and by a few cells of brood. */
const TOLERANCE = 0.1;
const FEW_CELLS = 40;

test('the temperature never jumps, also not at the turn of the year', () => {
  let before = airTemp(NOON, calendar(0).season, 0, 0);
  for (let time = STEP_S; time <= YEAR_S + STEP_S; time += STEP_S) {
    const { season } = calendar(time);
    const now = airTemp(NOON, season, 0, 0);
    assert.ok(Math.abs(now - before) <= MAX_CHANGE, `season ${season.toFixed(2)}: ${before} → ${now} °C`);
    before = now;
  }
});

const measure = (colony: Colony) => ({
  time: colony.time,
  population: colony.pop,
  brood: colony.brood,
  food: colony.honey + colony.nectar,
});

/** A world that was stored at `epoch` and is opened again `seconds` later. */
function reopen(epoch: number, seconds: number) {
  const store = new Store(':memory:');
  const options = { store, seed: 3, bees: 0, hornets: false };
  const before = new Game({ ...options, epoch });
  before.saveAll();
  const begin = performance.now();
  const after = new Game({ ...options, epoch: epoch + seconds });
  const duration = performance.now() - begin;
  return { saved: before.colony.save(), before: measure(before.colony), after: measure(after.colony), duration };
}

/** What becomes of the same colony in a server that keeps running. */
function keepRunning(saved: ReturnType<Colony['save']>, epoch: number, seconds: number) {
  const rng = new Rng(9);
  const colony = new Colony(rng);
  colony.load(saved);
  const sky = new Sky(rng, epoch);
  for (let elapsed = 0; elapsed < seconds; elapsed += COLONY_STEP_S) {
    sky.step(COLONY_STEP_S, epoch + elapsed);
    colony.step(COLONY_STEP_S, { season: sky.calendar.season, night: sky.night, rain: sky.rain, air: sky.temp });
  }
  return measure(colony);
}

const BEGINNINGS = [
  ['summer', 1.1],
  ['autumn', 2.1],
  ['winter', 3.05],
  ['spring', 0.1],
] as const;

for (const [name, season] of BEGINNINGS) {
  test(`an hour without a server is an hour for the colony (${name})`, () => {
    const epoch = epochFor(season, 0.4);
    const { saved, before, after } = reopen(epoch, HOUR_S);
    const expected = keepRunning(saved, epoch, HOUR_S);
    assert.ok(Math.abs(after.time - before.time - HOUR_S) < 10, `${after.time - before.time} s`);
    for (const value of ['population', 'food', 'brood'] as const) {
      const allowed = expected[value] * TOLERANCE + (value === 'brood' ? FEW_CELLS : 0);
      const difference = Math.abs(after[value] - expected[value]);
      assert.ok(difference <= allowed, `${value} ${after[value]} instead of ${expected[value]}`);
    }
  });
}

test('after a long pause only the last year is lived, and the start stays quick', () => {
  const { before, after, duration } = reopen(epochFor(1, 0.4), YEAR_S * 200);
  assert.ok(after.time - before.time < YEAR_S + 10);
  assert.ok(after.population > 500);
  assert.ok(duration < 6000, `${duration.toFixed(0)} ms`);
});

test('a clock that was set back changes nothing', () => {
  const { before, after } = reopen(epochFor(1, 0.4), -HOUR_S);
  assert.equal(after.time, before.time);
});
