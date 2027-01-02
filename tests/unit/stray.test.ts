// Lost bee: traces of her scent lead to the stone where she sits. Food or warmth brings her round, and she follows home.
import assert from 'node:assert/strict';
import test from 'node:test';
import { possible } from '../../server/duty.ts';
import { findLostBee } from '../../server/game/lost-bee.ts';
import type { Game } from '../../server/game.ts';
import { Act, Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { STRAY } from '../../shared/scenes.ts';
import { GROUNDS } from '../../shared/wild.ts';
import { Hit, Surface } from '../../shared/world.ts';
import { care, flyTo, standOn, stop } from './couple.ts';
import { advance, type Player, placeInAir } from './helpers.ts';
import { begin, partsOf, playUntilDone, type Solo, startPair, startSolo } from './scene-play.ts';

const news = (player: Player) => player.messages('scene').map(({ e }) => e);
const lostBeeOf = (game: Game) => game.entities.find(({ bot, gone }) => !gone && bot?.role === 'lost' && !!bot.scene);
const followerOf = (game: Game) => game.entities.find(({ bot, gone }) => !gone && bot?.role === 'fledgling');

function startSearch(setup = {}): Solo {
  const solo = startSolo(setup);
  advance(solo.game, 0.1, [solo.player]);
  begin(solo.game, solo.player, 'stray');
  return solo;
}

/** Hovers at each trace for as long as it takes. */
function followTraces({ game, player, entity }: Solo) {
  const traces: number[][] = [];
  for (let trace = 0; trace < STRAY.traces; trace++) {
    const [x, y, z] = entity.duty!.at!;
    traces.push([x, y, z]);
    advance(game, STRAY.sniff + 0.2, [player], () => {
      care(entity);
      placeInAir(entity, x, y, z);
    });
  }
  return traces;
}

/** Stands beside her, on the same stone. */
function standBeside(game: Game, player: Player) {
  const { x, y, z } = lostBeeOf(game)!.body;
  standOn(game, player, [x + 1.8, y, z]);
}

test('she sits on a stone that stands out of the grass, too weak to fly', () => {
  const surface = new Hit();
  for (let seed = 1; seed <= 8; seed++) {
    const { game, player, entity } = startSearch({ seed });
    const bee = lostBeeOf(game);
    assert.ok(bee, `seed ${seed}`);
    advance(game, 1, [player], () => void care(entity));
    const { x, y, z, mode } = bee.body;
    const { world } = game;
    world.nearest(x, y, z, surface);
    assert.deepEqual([mode, surface.tag], [Mode.walk, Surface.stone]);
    assert.ok(y > world.height(x, z) + 3 && y > world.water(x, z));
    assert.ok(bee.isUntouchable && bee.energy < 10);
    assert.equal(bee.act, Act.sleep);
    const distance = Math.hypot(x - entity.body.x, z - entity.body.z);
    assert.ok(distance > 190 && distance < 640, `${distance} cm`);
  }
});

test('the traces lead to her, and each has to be smelled for a moment', () => {
  const solo = startSearch();
  const { game, player, entity } = solo;
  const bee = lostBeeOf(game)!;
  const [x, y, z] = entity.duty!.at!;
  placeInAir(entity, x, y, z);
  advance(game, 0.4, [player]);
  assert.equal(entity.duty!.n, 0, 'whoever only flies through smells nothing');
  const start = { x: entity.body.x, z: entity.body.z };
  const traces = followTraces(solo);
  const distances = traces.map(([traceX, , traceZ]) => Math.hypot(traceX! - bee.body.x, traceZ! - bee.body.z));
  assert.ok(distances[0]! > distances[1]! && distances[1]! > distances[2]!, distances.join());
  assert.ok(Math.hypot(start.x - bee.body.x, start.z - bee.body.z) > distances[1]!);
  assert.deepEqual(news(player), ['traced', 'traced', 'traced']);
  assert.deepEqual([entity.duty!.n, entity.duty!.foe![0]], [3, bee.id]);
});

test('with nectar in the crop a bee feeds her, and she follows home', () => {
  const solo = startSearch();
  const { game, player, entity } = solo;
  entity.nectar = 0.6;
  followTraces(solo);
  assert.equal(entity.duty!.part, 'feed');
  playUntilDone(
    solo,
    'stray',
    (_second, tick) => {
      const { part } = entity.duty!;
      if (part === 'feed') {
        if (tick < 5) standBeside(game, player);
        player.input.btn = tick > 12 ? Button.use : 0;
      } else if (part === 'bring') {
        const { body } = entity;
        // up first, and not faster than she can follow
        if (body.mode === Mode.walk || body.y < 110) flyTo(player, [body.x, 130, body.z]);
        else flyTo(player, game.world.gate(25));
        player.input.btn = body.mode === Mode.walk ? Button.up : 0;
      }
    },
    { seconds: 90, risk: 2 },
  );
  assert.deepEqual(news(player), ['traced', 'traced', 'traced', 'helped']);
  assert.deepEqual(partsOf(player, 'stray'), ['sniff', 'feed', 'bring']);
  assert.ok(entity.nectar < 0.6, 'it has given some of it away');
  // she flies in and nobody can tell her from the others any more
  stop(player);
  advance(game, 15, [player], () => !followerOf(game));
  assert.ok(!followerOf(game));
});

test('with an empty crop a bee warms her', () => {
  const solo = startSearch();
  const { game, player, entity } = solo;
  followTraces(solo);
  assert.equal(entity.duty!.part, 'warm');
  standBeside(game, player);
  const seconds = advance(game, 12, [player], () => {
    care(entity);
    player.input.btn = Button.warm;
    return entity.duty!.n > STRAY.traces;
  });
  assert.ok(seconds > STRAY.warming - 1 && seconds < STRAY.warming + 1.5, `${seconds} s`);
  advance(game, 0.3, [player]);
  assert.equal(news(player).at(-1), 'helped');
  assert.equal(entity.duty!.part, 'bring');
  assert.ok(followerOf(game), 'she follows');
});

test('she has to be there when her guide reaches the entrance', () => {
  const solo = startSearch();
  const { game, player, entity } = solo;
  followTraces(solo);
  standBeside(game, player);
  advance(game, 12, [player], () => {
    care(entity);
    player.input.btn = Button.warm;
    return entity.duty!.n > STRAY.traces;
  });
  stop(player);
  advance(game, 0.2, [player]);
  const bee = followerOf(game)!;
  const far = bee.distanceSquaredTo({ x: 0, y: 99, z: -630 }) ** 0.5;
  assert.ok(far > 150);
  const wait = () => {
    care(entity);
    placeInAir(entity, ...game.world.gate(25));
  };
  advance(game, 0.5, [player], () => void wait());
  assert.equal(entity.duty!.k, 'stray');
  const seconds = advance(game, 40, [player], () => {
    wait();
    return entity.duty?.k !== 'stray';
  });
  assert.ok(seconds > 2 && seconds < 30, `${seconds} s`);
});

test('a young bee looks for her in a harmless field, and nobody is sent farther away than needed', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { game, player, entity } = startSolo({ seed });
    entity.age = 5;
    advance(game, 0.1, [player]);
    begin(game, player, 'stray');
    const { x, z } = lostBeeOf(game)!.body;
    assert.equal(GROUNDS[game.world.zone(x, z)]!.risk, 1);
    assert.ok(Math.hypot(x, z + 700) < 820);
  }
});

test('whoever gives up leaves her there, and she is gone when nobody is near any more', () => {
  const { game, player, entity } = startSearch();
  const bee = lostBeeOf(game)!;
  // the pair of an adventure finds another one
  const other = findLostBee(game);
  assert.notEqual(other, bee);
  game.message(player.client, { t: 'skip' });
  advance(game, 0.3, [player]);
  assert.ok(!bee.gone);
  placeInAir(entity, 0, 120, -560);
  advance(game, 62, [player], () => {
    care(entity);
    placeInAir(entity, 0, 120, -560);
  });
  assert.ok(bee.gone);
  assert.ok(!other.gone);
});

test('two look for the same one, and she follows one of them', () => {
  const { game, both } = startPair();
  const [ada, bora] = both;
  begin(game, ada, 'stray');
  advance(game, 0.1, both);
  assert.equal(game.entities.filter(({ bot }) => bot?.role === 'lost').length, 1);
  assert.deepEqual(ada.entity.duty!.at, bora.entity.duty!.at);
  assert.equal(ada.entity.duty!.goal, STRAY.traces + 2);
  const [x, y, z] = ada.entity.duty!.at!;
  advance(game, STRAY.sniff + 0.3, both, () => {
    for (const { entity } of both) care(entity);
    placeInAir(bora.entity, x, y, z);
  });
  advance(game, 0.2, both);
  assert.deepEqual([ada.entity.duty!.n, bora.entity.duty!.n], [1, 1]);
  assert.deepEqual(
    ada.messages('scene').map(({ id }) => id),
    [bora.entity.id],
  );
});

test('it can be done at night as well, but not in the rain', () => {
  const { game, player, entity } = startSolo({ season: 1.35, day: 0.95 });
  advance(game, 1, [player]);
  assert.ok(possible(game, entity, 'stray'));
  game.sky.rain = 0.6;
  assert.ok(!possible(game, entity, 'stray'));
});
