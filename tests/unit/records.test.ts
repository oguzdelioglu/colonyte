// Reasons to go on: records on the life card, a quick next life, the bonus of a flight and the ghost of a race.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { payHaul } from '../../server/acts/haul.ts';
import { makeDuty, send } from '../../server/duty/assign.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Cell, neighbors } from '../../shared/comb.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { type Flight, flightAt, GHOST_RATE, PathRecorder, unpackPath } from '../../shared/ghost.ts';
import { HAUL_FROM, HAUL_FULL, haulXp } from '../../shared/haul.ts';
import { compareWithRecords, raiseRecords } from '../../shared/records.ts';
import { RACE_COURSES, RINGS, ringAt } from '../../shared/rings.ts';
import { World } from '../../shared/world.ts';
import {
  advance,
  cellInFront,
  createGame,
  type GameSetup,
  MIDDLE_CELL,
  Player,
  placeInAir,
  workOn,
} from './helpers.ts';

/** A forager that has finished its lessons. */
function startForager(setup: GameSetup = {}) {
  const game = createGame({ bees: 4, ...setup });
  const player = new Player(game).join({ kind: Kind.bee });
  advance(game, 0.2, [player]);
  const { entity } = player;
  game.emerge(entity);
  entity.owner!.profile.meta.taught = 3;
  Object.assign(entity, { age: 22, energy: 60, hp: 100, heat: 37 });
  return { game, player, entity };
}

/** Visits this many different flowers. */
function visitFlowers({ game, entity }: ReturnType<typeof startForager>, count: number) {
  for (const flower of game.world.flowers.slice(0, count)) {
    entity.hint = Hint.pollen;
    entity.hintTarget = flower.id;
    entity.body.mode = Mode.walk;
    entity.pollen = 0;
    game.flora.pollen[flower.id] = 1;
    workOn(game, entity, Hint.pollen, flower.id, () => entity.lastFlower === flower.id);
  }
}

test('records: what was broken comes first, then what was nearly reached', () => {
  const life = { duty: 8, flowers: 30, feed: 2, age: 4 };
  const lines = compareWithRecords(Kind.bee, life, { duty: 10, flowers: 20, feed: 9, age: 5 });
  assert.deepEqual(lines, [
    { k: 'flowers', v: 30, best: 20 },
    { k: 'duty', v: 8, best: 10 },
    { k: 'age', v: 4, best: 5 },
  ]);
});

test('records: a bad life is compared with the nearest record, honestly', () => {
  const lines = compareWithRecords(Kind.bee, { duty: 1, age: 1 }, { duty: 10, age: 4 });
  assert.deepEqual(lines, [{ k: 'age', v: 1, best: 4 }]);
  assert.deepEqual(compareWithRecords(Kind.bee, {}, { duty: 10 }), []);
});

test('records only rise', () => {
  assert.deepEqual(raiseRecords({ duty: 5, feed: 2 }, { duty: 3, age: 7 }), { duty: 5, feed: 2, age: 7 });
});

test('the life card brings the comparison, and the next life is measured by it', () => {
  const { game, player, entity } = startForager();
  const { meta } = entity.owner!.profile;
  meta.records = { duty: 3 };
  entity.stat.duty = 5;
  game.die(entity, null);
  advance(game, 0.1, [player]);
  const { card } = player.lastMessage('death');
  assert.deepEqual(card.rec[0], { k: 'duty', v: 5, best: 3 });
  assert.equal(meta.records.duty, 5);
});

for (const [weather, place] of [
  ['clear', 'at the entrance'],
  ['storm', 'on the comb'],
] as const) {
  test(`the next life begins ${place} when the weather is ${weather}`, () => {
    const { game, player, entity } = startForager();
    game.die(entity, null);
    game.sky.force = weather;
    advance(game, 20, [player]);
    game.message(player.client, { t: 'reborn', trait: 'crop', kind: Kind.bee });
    advance(game, 0.3, [player]);
    const next = player.entity;
    assert.notEqual(next, entity);
    assert.equal(next.body.mode, Mode.walk);
    assert.ok(next.duty, 'there is something to do at once');
    const gate = game.world.gate(0);
    const distance = Math.hypot(next.body.x - gate[0], next.body.y - gate[1], next.body.z - gate[2]);
    if (weather === 'clear') assert.ok(distance < 14, `${distance}`);
    else assert.ok(next.inside, 'inside');
  });
}

test('the bonus grows faster with every flower, up to a limit', () => {
  assert.equal(haulXp(HAUL_FROM - 1), 0);
  for (let n = HAUL_FROM; n < HAUL_FULL - 1; n++)
    assert.ok(haulXp(n + 2) - haulXp(n + 1) > haulXp(n + 1) - haulXp(n) - 1e-9);
  assert.equal(haulXp(HAUL_FULL + 9), haulXp(HAUL_FULL));
});

test('different flowers count once each, and are paid when the load is stored', () => {
  const setup = startForager();
  const { game, player, entity } = setup;
  visitFlowers(setup, 5);
  visitFlowers(setup, 5);
  assert.equal(entity.haul.length, 5);
  advance(game, 0.1, [player]);
  assert.equal(player.lastMessage('haul').n, 5);
  const skill = entity.xp.forager;
  entity.pollen = 0.05;
  const cell = game.colony.pick(Cell.clean, 20, () => game.rng.next());
  game.stand(entity, game.world.cell(cell));
  workOn(game, entity, Hint.storePollen, cell, () => entity.pollen === 0);
  advance(game, 0.1, [player]);
  assert.equal(player.lastMessage('haulpaid').n, 5);
  assert.ok(entity.xp.forager > skill + haulXp(5) * 0.99);
  assert.equal(entity.haul.length, 0);
  assert.equal(player.lastMessage('haul').n, 0);
});

test('a load is stored to the last drop, and only then the bonus is paid', () => {
  for (const load of [{ nectar: 1 }, { nectar: 0.5 }, { pollen: 1 }, { pollen: 0.55 }]) {
    const setup = startForager();
    const { game, player, entity } = setup;
    visitFlowers(setup, 4);
    game.stand(entity, game.world.cell(MIDDLE_CELL));
    advance(game, 0.2, [player]);
    Object.assign(entity, { nectar: 0, pollen: 0, ...load });
    const middle = cellInFront(game, entity);
    for (const cell of [middle, ...neighbors(middle, [])]) game.colony.set(cell, Cell.clean, 0);
    player.input.btn = Button.use;
    advance(game, 9, [player], () => !entity.haul.length);
    assert.equal(entity.nectar + entity.pollen, 0, JSON.stringify(load));
    assert.equal(entity.haul.length, 0);
  }
});

test('whoever is knocked down loses the bonus and half of the load', () => {
  const setup = startForager();
  const { game, player, entity } = setup;
  visitFlowers(setup, 4);
  Object.assign(entity, { nectar: 0.8, pollen: 0.4 });
  game.fall(entity, null);
  advance(game, 0.1, [player]);
  assert.equal(player.lastMessage('haullost').n, 4);
  assert.ok(Math.abs(entity.nectar - 0.4) < 0.05 && Math.abs(entity.pollen - 0.2) < 0.05);
  payHaul(game, entity);
  assert.equal(player.lastMessage('haulpaid'), undefined);
});

test('there is no bonus and no loss during the lessons', () => {
  const setup = startForager();
  setup.entity.owner!.profile.meta.taught = 0;
  visitFlowers(setup, 5);
  assert.equal(setup.entity.haul.length, 0);
});

test('a flight is packed and flown again on the same way', () => {
  const recorder = new PathRecorder();
  const place = (i: number) => [i * 10.4, 90 + Math.sin(i) * 5, -600 + i * i] as const;
  for (let i = 0; i < 20; i++) recorder.add(...place(i));
  const path = unpackPath(JSON.parse(JSON.stringify(recorder.packed)));
  const flight: Flight = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  for (let i = 0; i < 20; i++) {
    flightAt(path, i / GHOST_RATE, flight);
    const [x, y, z] = place(i);
    assert.ok(Math.hypot(flight.x - x, flight.y - y, flight.z - z) < 1, `place ${i}`);
  }
  flightAt(path, 5 / GHOST_RATE, flight);
  assert.ok(Math.abs(flight.vx - 10.4 * GHOST_RATE) < 6);
  flightAt(path, 99, flight);
  assert.ok(Math.abs(flight.x - place(19)[0]) < 1, 'it stays at the end');
});

test('every course of the race is free of the ground', () => {
  const world = new World();
  for (let course = 0; course < RACE_COURSES; course++) {
    for (let index = 0; index < RINGS.race!; index++) {
      const [x, y, z, radius] = ringAt(world, 'race', index, course);
      assert.ok(y - radius > world.height(x, z), `course ${course}, ring ${index}`);
    }
  }
});

test('a race is remembered, and the next one is flown against it', () => {
  const { game, player, entity } = startForager();
  const race = (secondsPerRing: number) => {
    entity.duty = makeDuty(game, entity, 'race', RINGS.race!, 'forager');
    entity.duty.course = 1;
    send(game, entity);
    for (let index = 0; index < RINGS.race!; index++) {
      const [x, y, z] = ringAt(game.world, 'race', index, 1);
      placeInAir(entity, x, y, z);
      advance(game, secondsPerRing, [player]);
    }
  };
  race(1);
  assert.equal(player.lastMessage('ghost').ms, 0);
  assert.equal(player.messages('split').length, 0);
  const first = player.lastMessage('raced');
  assert.equal(first.best, 0);
  assert.ok(Math.abs(first.ms - 5000) < 150, `${first.ms}`);

  race(0.8);
  const ghost = player.lastMessage('ghost');
  assert.equal(ghost.ms, first.ms);
  assert.ok(Math.abs(ghost.path.length / 3 - 5 * GHOST_RATE) <= 2);
  assert.ok(player.messages('split').every(({ d }) => d < 0));
  assert.equal(player.messages('split').length, RINGS.race! - 2);
  const second = player.lastMessage('raced');
  assert.equal(second.best, first.ms);

  race(1.2);
  assert.equal(entity.owner!.profile.meta.races![1]!.ms, second.ms, 'a slower flight changes nothing');
});
