// The nest of the hornets through the year, and what the work for it is worth.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HORNET_TASKS, NEST_FOOD } from '../../server/duty/catalog.ts';
import { finish } from '../../server/duty/completion.ts';
import { possible } from '../../server/duty/conditions.ts';
import { force } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Store } from '../../server/persist.ts';
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { HATCHING_SECONDS, juiceOf, nextStorey, PLAYER_PREY, STOREY_XP, STOREYS, storeyOf } from '../../shared/nest.ts';
import { advance, createGame, epochFor, makeExperienced, Player, placeInAir } from './helpers.ts';

const hornets = (game: Game) => game.countAlive(Kind.hornet, ({ bot }) => !!bot);
const news = (player: Player) => player.messages('nest').map(({ e, n, xp }) => [e, n, xp]);

function feed(hornet: Entity, game: Game, times: number) {
  for (let i = 0; i < times; i++) {
    hornet.prey = 1;
    game.nest.feed(hornet);
  }
}

test('storeys: what each one needs, and how far the next one is', () => {
  assert.deepEqual([storeyOf(0), storeyOf(3), storeyOf(4), storeyOf(1e6)], [1, 1, 2, STOREYS.length]);
  assert.equal(nextStorey(0), 0);
  assert.equal(nextStorey((STOREYS[1] + STOREYS[2]) / 2), 0.5);
  assert.equal(nextStorey(1e6), 1);
});

test('a young queen founds the nest in spring, and the hornets are told', () => {
  const game = createGame({ epoch: epochFor(0.345), hornets: true });
  const player = new Player(game).join({ kind: Kind.hornet });
  assert.deepEqual([game.nest.storey, game.nest.workers], [0, 0]);
  advance(game, 30, [player]);
  assert.deepEqual([game.nest.storey, game.nest.growth, game.nest.workers], [1, 0, 0]);
  assert.deepEqual(news(player), [['founded', 1, undefined]]);
  const told = player.messages('chat').flatMap(({ l }) => l as { what?: string; note?: string }[]);
  assert.deepEqual(told.find(({ what }) => what === 'nest')?.note, 'founded 1');
});

test('prey makes it grow, and everyone who has brought some earns by it', () => {
  const game = createGame({ season: 0.4, hornets: true });
  const hunter = new Player(game).join({ name: 'Ada', kind: Kind.hornet });
  const idler = new Player(game).join({ name: 'Bora', kind: Kind.hornet });
  const bot = game.spawnBot(Kind.hornet);
  feed(bot, game, 1);
  assert.equal(game.nest.growth, 1 / STOREYS[1]);
  feed(hunter.entity, game, 1);
  assert.equal(game.nest.storey, storeyOf(1 + PLAYER_PREY));
  advance(game, 0.2, [hunter, idler]);
  assert.deepEqual(news(hunter), [['grown', 2, STOREY_XP]]);
  assert.deepEqual(news(idler), [['grown', 2, undefined]]);
  const { nurse } = hunter.entity.xp;
  assert.ok(nurse > STOREY_XP && !idler.entity.xp.nurse, `${nurse}`);
});

test('a larger nest has more workers and more juice', () => {
  const game = createGame({ season: 1.2, hornets: true, bees: 42 });
  const { nest } = game;
  const start = { storey: nest.storey, workers: nest.workers };
  assert.equal(hornets(game), start.workers, 'a new world has all its workers at once');
  const hunter = game.spawnBot(Kind.hornet);
  feed(hunter, game, STOREYS[3]);
  assert.ok(nest.storey > start.storey && nest.workers > start.workers);
  assert.ok(nest.sugar <= juiceOf(nest.storey) && nest.sugar > juiceOf(start.storey));
});

test('another worker takes the place of a fallen one after minutes, and the nest loses some prey', () => {
  const game = createGame({ season: 1.2, hornets: true, bees: 28 });
  const { nest } = game;
  for (const entity of game.entities) if (entity.isHornet) entity.bot!.timer = 1e6;
  const before = { workers: hornets(game), storey: nest.storey, growth: nest.growth };
  const fallen = game.entities.find(({ isHornet }) => isHornet)!;
  game.fall(fallen, null);
  if (fallen.alive) game.die(fallen, null);
  assert.ok(nest.growth < before.growth && nest.storey === before.storey);
  const seconds = advance(game, 300, [], () => {
    for (const entity of game.entities) if (entity.isHornet && entity.alive) entity.hp = 100;
    return hornets(game) === before.workers;
  });
  assert.ok(seconds > HATCHING_SECONDS[1] && seconds <= HATCHING_SECONDS[0] + 2, `${seconds.toFixed(0)} s`);
});

test('the frost ends it: nobody hatches any more, and the juice dries up', () => {
  const game = createGame({ epoch: epochFor(2.896), hornets: true });
  const player = new Player(game).join({ kind: Kind.hornet });
  const { storey } = game.nest;
  assert.ok(storey > 0 && !game.nest.workers && !hornets(game));
  advance(game, 20, [player]);
  assert.equal(game.nest.storey, 0);
  assert.deepEqual(news(player), [['ended', storey, undefined]]);
  game.nest.sugar = 60;
  advance(game, 130, [player]);
  assert.equal(game.nest.sugar, 0);
  feed(player.entity, game, 9);
  assert.equal(game.nest.storey, 0, 'in winter there is nothing to grow');
});

test('it is stored with the world, and last year’s nest is gone', () => {
  const store = new Store(':memory:');
  const game = createGame({ season: 1.2, hornets: true, store });
  feed(game.spawnBot(Kind.hornet), game, 15);
  const { storey, growth, fed } = game.nest;
  game.saveAll(true);
  const again = createGame({ season: 1.21, hornets: true, store });
  assert.deepEqual([again.nest.storey, again.nest.growth, again.nest.fed], [storey, growth, fed]);
  again.saveAll(true);
  const nextYear = createGame({ hornets: true, store, epoch: epochFor(0.6, 0.4) + 14400 });
  assert.deepEqual([nextYear.nest.storey, nextYear.nest.fed], [1, 0]);
});

test('the nest of an older server is read as well', () => {
  const store = new Store(':memory:');
  const game = createGame({ season: 1.5, store });
  store.setWorld('colony', { colony: game.colony.save(), nest: { sugar: 33, larvae: 12, fed: 400 }, at: game.now() });
  const { nest } = createGame({ season: 1.5, store });
  assert.ok(nest.storey > 1 && nest.fed === 0 && nest.sugar > 30);
});

// ---- work ----

test('every task of a hornet pays experience in a job', () => {
  const game = createGame();
  const player = new Player(game).join({ kind: Kind.hornet });
  makeExperienced(player.entity);
  for (const [name, , job] of [...HORNET_TASKS, NEST_FOOD]) {
    const before = player.entity.xp[job];
    force(game, player.entity, name);
    finish(game, player.entity, player.entity.duty!);
    assert.ok(player.entity.xp[job] > before, name);
  }
  advance(game, 0.2, [player]);
  const paid = player.messages('done').map(({ k, xp, job }) => [k, xp > 0, job]);
  assert.deepEqual(paid[0], ['prey', true, 'guard']);
  assert.ok(paid.every(([, hasXp]) => hasXp));
  const [offer] = player.messages('offer');
  assert.ok(offer.l.every(({ xp }: { xp: number }) => xp > 0));
});

test('prey from an unfair fight is worth nothing: neither food nor a task', () => {
  const game = createGame({ bees: 0 });
  const player = new Player(game).join({ kind: Kind.hornet });
  const victim = new Player(game).join({ name: 'Young' });
  const hornet = player.entity;
  game.emerge(victim.entity);
  for (const entity of [hornet, victim.entity]) makeExperienced(entity);
  hornet.kin = 90;
  force(game, hornet, 'prey');
  placeInAir(hornet, 0, 120, 300);
  Object.assign(hornet, { holding: victim.entity });
  Object.assign(victim.entity, { holder: hornet, heldSeconds: 99, hp: 10 });
  victim.entity.body.mode = Mode.held;
  game.combat.step(hornet, 1 / 30);
  assert.ok(!victim.entity.alive);
  assert.deepEqual([hornet.prey, hornet.duty!.k, hornet.duty!.n, hornet.stat.prey ?? 0], [0, 'prey', 0, 0]);
});

test('in winter hornets raid the hive on a mild day', () => {
  const noon = createGame({ season: 3.3, day: 0.5 });
  const raider = new Player(noon).join({ kind: Kind.hornet });
  noon.sky.temp = 9;
  assert.ok(possible(noon, raider.entity, 'loot'));
  noon.sky.temp = -8;
  assert.ok(!possible(noon, raider.entity, 'loot'));
});
