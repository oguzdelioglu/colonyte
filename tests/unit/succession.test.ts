// The queen and those who follow her: young queens grow up in cells of their own, and a crowded colony divides.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Colony } from '../../server/colony.ts';
import { Cell, cellSide } from '../../shared/comb.ts';
import { Rng } from '../../shared/rng.ts';
import { simulateYears } from '../sim/colony-years.ts';

const SUMMER_DAY = { season: 1.1, night: 0, rain: 0, air: 24 };

/** A colony in the middle of a summer day, and what it has reported. */
function createColony(seed = 1) {
  const colony = new Colony(new Rng(seed));
  const events: string[] = [];
  colony.onEvent = (event) => events.push(event);
  return { colony, events };
}

function run(colony: Colony, seconds: number, env = SUMMER_DAY, until: () => boolean = () => false): number {
  for (let elapsed = 0; elapsed < seconds; elapsed++) {
    if (until()) return elapsed;
    colony.step(1, env);
  }
  return seconds;
}

test('after the death of the queen the colony raises a new one by itself', () => {
  const { colony, events } = createColony();
  colony.succession.loseQueen();
  const heirs = colony.cellsOf(Cell.queen);
  assert.equal(heirs.length, 4, 'four cells for young queens');
  assert.deepEqual(new Set(heirs.map(cellSide)), new Set([2, 3]), 'on both sides of the middle comb');
  const eggs = colony.count[Cell.egg]!;
  run(colony, 360);
  assert.equal(colony.summary().queen, 0);
  assert.ok(colony.count[Cell.egg]! < eggs / 2, 'nobody lays eggs');
  assert.ok(colony.level(heirs[0]!) >= 10, 'the cells show how far they are');
  run(colony, 200);
  assert.deepEqual(events, ['newqueen']);
  assert.equal(colony.summary().queen, 1);
  assert.equal(colony.count[Cell.queen], 0, 'the others have made room');
  assert.ok(heirs.includes(colony.succession.cradle), 'she has hatched from one of the cells');
});

test('royal jelly given by hand brings the new queen much earlier', () => {
  const { colony, events } = createColony();
  colony.succession.loseQueen();
  const [cell] = colony.cellsOf(Cell.queen);
  assert.ok(colony.succession.nourish(cell!));
  assert.ok(!colony.succession.nourish(cell!), 'she has enough for a while');
  const seconds = run(colony, 480, SUMMER_DAY, () => {
    for (const heir of colony.cellsOf(Cell.queen)) colony.succession.nourish(heir);
    return events.length > 0;
  });
  assert.ok(seconds > 20 && seconds < 120, `it took ${seconds} s`);
  assert.ok(!colony.succession.nourish(cell!), 'there is nobody left to feed');
});

test('a crowded colony wants to divide, raises young queens and swarms on a fine day', () => {
  const { colony, events } = createColony(3);
  colony.pop = 4200;
  run(colony, 1200, SUMMER_DAY, () => events.includes('heirs'));
  assert.deepEqual(events, ['heirs']);
  assert.ok(colony.summary().heirs !== undefined);
  // it waits for good weather
  const rain = { ...SUMMER_DAY, rain: 0.7 };
  colony.pop = 4200;
  run(colony, 1500, rain, () => {
    colony.pop = Math.max(colony.pop, 4200);
    return false;
  });
  assert.equal(colony.summary().mood, 1);
  assert.ok(colony.succession.isReady);
  assert.ok(!events.includes('swarm'), 'not in the rain');
  const before = { pop: colony.pop, generation: colony.generation };
  run(colony, 700, SUMMER_DAY, () => events.includes('swarm'));
  assert.ok(events.includes('swarm'));
  assert.ok(colony.pop < before.pop * 0.6, 'nearly half of the bees have left');
  assert.equal(colony.generation, before.generation + 1);
  assert.equal(colony.summary().queen, 0, 'the old queen has left with them');
  const seconds = run(colony, 480, SUMMER_DAY, () => events.includes('newqueen'));
  assert.ok(seconds < 120, `the young queens were nearly ready, it took ${seconds} s`);
  colony.pop = 5000;
  run(colony, 900);
  assert.ok(!colony.succession.hasHeirs && colony.summary().mood === 0, 'only once in a year');
});

test('a colony with enough room does not think of it', () => {
  const { colony, events } = createColony(4);
  colony.pop = 1500;
  run(colony, 2400, SUMMER_DAY, () => {
    colony.pop = 1500;
    return false;
  });
  assert.deepEqual(events, []);
  assert.equal(colony.summary().mood, 0);
});

test('young queens are given up when the time for a swarm is over', () => {
  const { colony, events } = createColony(5);
  colony.pop = 4500;
  run(colony, 1200, SUMMER_DAY, () => events.includes('heirs'));
  assert.ok(colony.succession.hasHeirs);
  run(colony, 400, { ...SUMMER_DAY, season: 1.9 });
  assert.ok(!colony.succession.hasHeirs);
  assert.deepEqual(events, ['heirs']);
});

test('a queen who is fed lays more eggs than a hungry one', () => {
  const layIn = (care: number) => {
    const { colony } = createColony(6);
    colony.queenCare = care;
    run(colony, 350);
    return colony.count[Cell.egg]!;
  };
  const hungry = layIn(0);
  const fed = layIn(1);
  assert.ok(fed > hungry * 1.3, `${fed} eggs instead of ${hungry}`);
});

test('every three years bring at least one swarm, also when nobody helps', () => {
  for (const seed of [1, 2, 3, 4]) {
    const swarmsIn = (years: number) => simulateYears(seed, years).events.filter((event) => event === 'swarm').length;
    assert.ok(swarmsIn(3) >= 1, `seed ${seed}: no swarm`);
  }
});

test('the winter is felt in every hive, and shivering helps', () => {
  const winterNight = { season: 3.5, night: 1, rain: 0, air: -4 };
  const temperatureWith = (pop: number, warmth = 0) => {
    const { colony } = createColony(7);
    run(colony, 300, winterNight, () => {
      colony.pop = pop;
      colony.warmth += warmth;
      return false;
    });
    return colony.temp;
  };
  const small = temperatureWith(1000);
  const usual = temperatureWith(2500);
  const large = temperatureWith(6000);
  assert.ok(small < usual && usual < large, `${small}, ${usual}, ${large}`);
  assert.ok(large < 33.5, 'a large cluster feels the frost as well');
  assert.ok(small > 26, 'a small one survives it');
  const oneHelper = temperatureWith(2500, 0.045);
  const fourHelpers = temperatureWith(2500, 4 * 0.045);
  assert.ok(oneHelper > usual + 0.6, `one player warms: ${usual} → ${oneHelper}`);
  assert.ok(fourHelpers > 33.9 && fourHelpers <= 34.7, `four players hold the cold off: ${fourHelpers}`);
});

test('old cells wear out, and some always wait for the builders', () => {
  const { colony } = simulateYears(8, 1);
  assert.ok(colony.count[Cell.worn]! >= 40, `${colony.count[Cell.worn]} worn cells`);
  assert.ok(colony.count[Cell.worn]! <= 160);
  const [cell] = colony.cellsOf(Cell.worn);
  assert.equal(colony.store(cell!, Cell.nectar, 5), 0, 'nothing goes in');
  assert.ok(colony.repair(cell!));
  assert.equal(colony.type(cell!), Cell.clean);
  assert.ok(!colony.repair(cell!));
});

test('the state of the succession survives a restart, and older saves can be read', () => {
  const { colony } = createColony(9);
  colony.succession.loseQueen();
  run(colony, 200);
  const saved = JSON.parse(JSON.stringify(colony.save()));
  const restored = new Colony(new Rng(1));
  restored.load(saved);
  assert.equal(restored.succession.hasQueen, false);
  assert.ok(Math.abs(restored.succession.growth - colony.succession.growth) < 1e-9);
  assert.equal(restored.count[Cell.queen], 4);

  const { succession: _, ...older } = createColony(10).colony.save();
  const withQueen = new Colony(new Rng(1));
  withQueen.load({ ...older, queenless: 0 });
  assert.ok(withQueen.succession.hasQueen);
  const withoutQueen = new Colony(new Rng(1));
  withoutQueen.load({ ...older, queenless: 300 });
  assert.ok(!withoutQueen.succession.hasQueen && withoutQueen.succession.hasHeirs);
});
