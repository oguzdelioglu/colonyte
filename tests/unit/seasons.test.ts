// The year: the temperature changes slowly, and the colony lives on while the server is off.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Colony } from '../../server/colony.ts';
import { Game } from '../../server/game.ts';
import { Store } from '../../server/persist.ts';
import { Sky } from '../../server/weather.ts';
import { DAY_S, YEAR_S } from '../../shared/constants.ts';
import { Rng } from '../../shared/rng.ts';
import { airTemp, calendar, NIGHT_SHARE, secondsUntil, shareOfDay } from '../../shared/seasons.ts';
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

test('the night is shorter than the day, and the time of day never jumps', () => {
  const sunset = 0.75;
  const night = secondsUntil(0, 1 - sunset) + DAY_S - secondsUntil(0, sunset);
  assert.ok(Math.abs(night - DAY_S * NIGHT_SHARE) < 1e-6, `${night} s`);
  assert.ok(night < DAY_S / 2);
  let before = calendar(0).day;
  assert.equal(before, 0, 'the whole day begins at midnight');
  for (let time = 1; time < DAY_S; time++) {
    const { day } = calendar(time);
    assert.ok(day > before && day - before < 0.005, `${time} s: ${before} → ${day}`);
    assert.ok(Math.abs(shareOfDay(day) - time / DAY_S) < 1e-9, `${time} s: the way back`);
    before = day;
  }
});

test('the next time it is as late as this is found from every moment', () => {
  for (const now of [0, 100, 400, 719, 1e9 + 7])
    for (const later of [0, 0.2, 0.25, 0.5, 0.8, 0.99]) {
      const { day } = calendar(now + secondsUntil(now, later));
      const difference = Math.abs(day - later);
      assert.ok(Math.min(difference, 1 - difference) < 1e-6, `${now}: ${later} → ${day}`);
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
