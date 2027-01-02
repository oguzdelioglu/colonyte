// First flight: three young bees follow a player through the rings and home again.
import assert from 'node:assert/strict';
import test from 'node:test';
import { possible } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { RINGS, ringAt } from '../../shared/rings.ts';
import { YOUNG } from '../../shared/scenes.ts';
import { Hit } from '../../shared/world.ts';
import { care, flyTo, stop } from './couple.ts';
import { advance, type Player, placeInAir } from './helpers.ts';
import { begin, partsOf, playUntilDone, type Solo, startPair, startSolo } from './scene-play.ts';

const news = (player: Player) => player.messages('scene').map(({ e }) => e);
const childrenOf = (game: Game) => game.entities.filter(({ bot, gone }) => bot?.role === 'fledgling' && !gone);

function startFlight(setup = {}): Solo {
  const solo = startSolo(setup);
  const { game, player, entity } = solo;
  placeInAir(entity, ...game.world.gate(80));
  advance(game, 0.1, [player]);
  begin(game, player, 'young');
  return solo;
}

/** Flies where the task says, and waits when somebody is missing. */
function guide(game: Game, player: Player) {
  const { entity } = player;
  care(entity);
  const { part, at, foe } = entity.duty!;
  const stray = foe && game.byId.get(foe[0]);
  if (stray) flyTo(player, [stray.body.x, stray.body.y, stray.body.z]);
  else if (part === 'pause' || !at) stop(player);
  else flyTo(player, [at[0], at[1], at[2]]);
}

test('the rings of the young ones lie in the open air, and the last one at the entrance', () => {
  const { game } = startSolo();
  const surface = new Hit();
  for (let index = 0; index < RINGS.young!; index++) {
    const [x, y, z] = ringAt(game.world, 'young', index);
    assert.ok(game.world.nearest(x, y, z, surface).d > 12, `ring ${index}: ${surface.d} cm`);
  }
  const [x, y, z] = ringAt(game.world, 'young', RINGS.young! - 1);
  const door = game.world.gate(0);
  assert.ok(Math.hypot(x - door[0], y - door[1], z - door[2]) < 60);
});

test('they come out when somebody waits in front of the entrance', () => {
  const { game, player, entity } = startFlight();
  assert.equal(entity.duty!.part, 'meet');
  advance(game, 1, [player], () => void care(entity));
  assert.equal(childrenOf(game).length, 0);
  const [x, y, z] = entity.duty!.at!;
  placeInAir(entity, x, y, z);
  advance(game, 0.2, [player]);
  const children = childrenOf(game);
  assert.equal(children.length, YOUNG.bees);
  assert.ok(children.every(({ isGuest, isUntouchable }) => isGuest && isUntouchable));
  assert.ok(['lead', 'pause'].includes(entity.duty!.part!));
});

test('whoever leads them through all rings and fetches the strays has done the task', () => {
  for (const seed of [1, 2, 3]) {
    const solo = startFlight({ seed });
    const { game, player } = solo;
    const seconds = playUntilDone(solo, 'young', () => guide(game, player), { seconds: 120 });
    assert.ok(seconds < 75, `${seconds} s`);
    assert.deepEqual(news(player), ['strayed', 'fetched', 'strayed', 'fetched']);
    const parts = partsOf(player, 'young');
    assert.equal(parts[0], 'meet');
    for (const part of ['lead', 'fetch']) assert.ok(parts.includes(part), part);
    // they fly home and are gone
    advance(game, 20, [player], () => childrenOf(game).length === 0);
    assert.equal(childrenOf(game).length, 0);
  }
});

test('a ring counts only when nobody is missing', () => {
  const { game, player, entity } = startFlight();
  const [x, y, z] = entity.duty!.at!;
  placeInAir(entity, x, y, z);
  advance(game, 0.2, [player]);
  const jump = (index: number) => {
    const [ringX, ringY, ringZ] = ringAt(game.world, 'young', index);
    placeInAir(entity, ringX, ringY, ringZ);
  };
  // they are still on their way out of the hive
  for (const child of childrenOf(game)) child.body.z = game.world.gate(0)[2] - 20;
  jump(0);
  advance(game, 0.1, [player]);
  assert.deepEqual([entity.duty!.part, entity.duty!.n], ['pause', 0]);
  advance(game, 6, [player], () => {
    care(entity);
    jump(0);
    return entity.duty!.n > 0;
  });
  assert.equal(entity.duty!.n, 1);
  // the first stray: now no ring counts until somebody has come to her
  assert.equal(entity.duty!.part, 'fetch');
  jump(1);
  advance(game, 0.5, [player]);
  assert.equal(entity.duty!.n, 1);
  const stray = game.byId.get(entity.duty!.foe![0])!;
  advance(game, 3, [player], () => void care(entity));
  placeInAir(entity, stray.body.x, stray.body.y, stray.body.z);
  advance(game, 0.3, [player]);
  assert.deepEqual(news(player), ['strayed', 'fetched']);
  assert.notEqual(entity.duty!.part, 'fetch');
});

test('for two: one flies ahead, the other one escorts them, and both can fetch a stray', () => {
  const { game, both } = startPair();
  const [ada, bora] = both;
  begin(game, ada, 'young');
  const [x, y, z] = ada.entity.duty!.at!;
  // she is the first one there, so they follow her
  placeInAir(bora.entity, x, y, z);
  placeInAir(ada.entity, x, y, z + 120);
  advance(game, 0.3, both);
  const children = childrenOf(game);
  assert.equal(children.length, YOUNG.bees, 'not more of them for two');
  assert.ok(children.every(({ bot }) => bot!.outing!.leader === bora.entity));
  assert.equal(ada.entity.duty!.part, 'escort');
  advance(game, 40, both, () => {
    guide(game, bora);
    care(ada.entity);
    const { part, at, foe } = ada.entity.duty!;
    const stray = foe && game.byId.get(foe[0]);
    if (stray) flyTo(ada, [stray.body.x, stray.body.y, stray.body.z]);
    else if (at) flyTo(ada, [at[0], at[1] + 12, at[2]]);
    return ada.entity.duty!.n >= 2 || part === undefined;
  });
  assert.ok(ada.entity.duty!.n >= 2);
  assert.equal(ada.entity.duty!.n, bora.entity.duty!.n);
  advance(game, 0.3, both);
  assert.deepEqual(news(ada), news(bora));
});

test('when the one they follow is gone they follow the other one', () => {
  const { game, both } = startPair();
  const [ada, bora] = both;
  begin(game, ada, 'young');
  const [x, y, z] = ada.entity.duty!.at!;
  placeInAir(ada.entity, x, y, z);
  placeInAir(bora.entity, x + 90, y, z);
  advance(game, 0.3, both);
  const leaderOf = (child: Entity) => child.bot!.outing!.leader;
  assert.ok(childrenOf(game).every((child) => leaderOf(child) === ada.entity));
  ada.leave();
  advance(game, 1.5, [bora], () => void care(bora.entity));
  assert.ok(childrenOf(game).length > 0);
  assert.ok(childrenOf(game).every((child) => leaderOf(child) === bora.entity));
});

test('young ones fly out by day, when it is dry and warm', () => {
  const at = (season: number, day: number, rain = 0) => {
    const { game, player, entity } = startSolo({ season, day });
    advance(game, 1, [player]);
    game.sky.rain = rain;
    return possible(game, entity, 'young');
  };
  assert.ok(at(1.35, 0.4));
  assert.ok(!at(1.35, 0.95), 'at night');
  assert.ok(!at(1.35, 0.4, 0.6), 'in the rain');
  assert.ok(!at(3.4, 0.4), 'in winter');
});
