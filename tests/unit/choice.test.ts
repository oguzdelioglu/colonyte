// Which work a bee gets: most of it outside, varied, suitable for its age, and what the colony needs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { findTask, isOutside } from '../../server/duty/catalog.ts';
import { PLAIN } from '../../server/duty/lessons.ts';
import { nextDuty } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Cell } from '../../shared/comb.ts';
import { GROUNDS } from '../../shared/wild.ts';
import { advance, createGame, MIDDLE_CELL, makeExperienced, Player } from './helpers.ts';

const TASKS = 400;
const AGES = { cleaner: 1.5, nurse: 7, builder: 15, guard: 19, forager: 30 };

/** A bee that has finished the lessons, in a hive with something to do everywhere. */
function start(setup: Parameters<typeof createGame>[0] = {}): { game: Game; entity: Entity } {
  const game = createGame({ bees: 14, hornets: true, season: 1.4, day: 0.45, ...setup });
  const player = new Player(game).join();
  const { entity } = player;
  game.emerge(entity);
  makeExperienced(entity);
  game.colony.gate = 0.2;
  for (let cell = 0; cell < 60; cell++) game.colony.set(MIDDLE_CELL + cell, Cell.dirty, 0);
  for (let cell = 60; cell < 90; cell++) game.colony.set(MIDDLE_CELL + cell, Cell.worn, 0);
  // the sky of this hour
  advance(game, 1, [player]);
  Object.assign(entity, { energy: 80, hp: 100, site: { x: 30, z: -480, sp: 6, q: 5 } });
  while (entity.duty!.step !== PLAIN) nextDuty(game, entity);
  return { game, entity };
}

/** The names of the next tasks, as if each of them were done at once. */
function draw({ game, entity }: { game: Game; entity: Entity }, count = TASKS): string[] {
  return Array.from({ length: count }, () => {
    nextDuty(game, entity);
    return entity.duty!.k;
  });
}

const shareOf = (names: readonly string[], isCounted: (name: string) => boolean) =>
  names.filter(isCounted).length / names.length;

test('at every age about seven of ten tasks lead out, and never two in a row are at home', () => {
  const solo = start();
  for (const [job, age] of Object.entries(AGES)) {
    solo.entity.age = age;
    const names = draw(solo);
    const share = shareOf(names, isOutside);
    assert.ok(share >= 0.65 && share <= 0.75, `${job}: ${(share * 100).toFixed(0)} % outside`);
    names.slice(1).forEach((name, index) => {
      assert.ok(isOutside(name) || isOutside(names[index]!), `${job}: ${names[index]} and ${name}, both at home`);
    });
    assert.ok(new Set(names).size >= 20, `${job}: only ${new Set(names).size} different tasks`);
  }
});

test('two tasks in a row never ask for the same with the hands, and none comes back soon', () => {
  const solo = start();
  for (const age of Object.values(AGES)) {
    solo.entity.age = age;
    const names = draw(solo);
    names.forEach((name, index) => {
      if (!index) return;
      const before = names[index - 1]!;
      assert.notEqual(findTask(name)!.motion, findTask(before)!.motion, `${before}, then ${name}`);
      assert.ok(!names.slice(Math.max(0, index - 3), index).includes(name), `${name} again`);
    });
  }
});

test('young bees are not sent into a fight, and only to harmless fields', () => {
  const solo = start();
  const { game, entity } = solo;
  for (const age of [AGES.cleaner, AGES.nurse]) {
    entity.age = age;
    for (let i = 0; i < TASKS; i++) {
      nextDuty(game, entity);
      const { k, zone } = entity.duty!;
      assert.notEqual(findTask(k)!.motion, 'fight', k);
      if (k === 'field') assert.equal(GROUNDS[zone!]!.risk, 1, `field in zone ${zone}`);
    }
  }
  entity.age = AGES.guard;
  const names = draw(solo);
  assert.ok(names.some((name) => findTask(name)!.motion === 'fight'));
  assert.ok(!names.some((name) => findTask(name)!.isDeadly), 'deadly work is only for those who choose it');
});

test('the work of the own age comes up more often, and so does what is lively', () => {
  const solo = start();
  const shares = Object.fromEntries(
    Object.entries(AGES).map(([job, age]) => {
      solo.entity.age = age;
      const atHome = draw(solo).filter((name) => !isOutside(name));
      return [job, { feed: shareOf(atHome, (k) => k === 'feed'), hungry: shareOf(atHome, (k) => k === 'hungry') }];
    }),
  );
  assert.ok(shares.nurse!.feed > shares.builder!.feed, JSON.stringify(shares));
  assert.ok(shares.nurse!.hungry > shares.cleaner!.hungry, JSON.stringify(shares));
  assert.ok(shares.nurse!.hungry > shares.nurse!.feed, JSON.stringify(shares));
});

test('in the rain everything is at home, and still varied', () => {
  const solo = start();
  solo.game.sky.rain = 1;
  const names = draw(solo, 100);
  assert.ok(!names.some(isOutside), names.find(isOutside));
  assert.ok(new Set(names).size >= 10);
  names.slice(1).forEach((name, index) => {
    assert.notEqual(findTask(name)!.motion, findTask(names[index]!)!.motion);
  });
});

test('a hot hive needs water and fresh air, and in a cold night the work inside is work for the cluster', () => {
  const solo = start();
  const isCooling = (name: string) => name === 'water' || name === 'breeze';
  const usual = shareOf(draw(solo), isCooling);
  solo.game.colony.temp = 37;
  const inHeat = shareOf(draw(solo), isCooling);
  assert.ok(inHeat > usual * 1.5, `${inHeat} instead of ${usual}`);

  const winter = start({ season: 3.3, day: 0.95 });
  const atHome = draw(winter).filter((name) => !isOutside(name));
  assert.ok(shareOf(atHome, (name) => ['warm', 'uncap', 'thaw'].includes(name)) > 0.35, [...new Set(atHome)].join());
});
