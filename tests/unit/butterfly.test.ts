// Butterfly: it flies in zigzag above its flowers, gets tired, and whoever comes near enough has touched it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { possible } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { BUTTERFLY } from '../../shared/scenes.ts';
import { GROUNDS } from '../../shared/wild.ts';
import { care, flyTo, stop } from './couple.ts';
import { advance, createGame, type Player, placeInAir } from './helpers.ts';
import { begin, partsOf, playUntilDone, type Solo, startPair, startSolo } from './scene-play.ts';

/** Without those that are on their way out of sight. */
const butterfliesOf = (game: Game) =>
  game.entities.filter((entity) => entity.kind === Kind.butterfly && game.wild.beastOf(entity)?.state !== 'leave');
const touchesOf = (player: Player) =>
  player.messages('scene').flatMap(({ e, id, n }): [number, number][] => (e === 'touched' ? [[id, n]] : []));
const overGround = (a: Entity['body'], b: Entity['body']) => Math.hypot(a.x - b.x, a.z - b.z);

function startChase(setup = {}, kind: number = Kind.bee): Solo & { butterfly: Entity } {
  const solo = startSolo(setup, kind);
  advance(solo.game, 0.1, [solo.player]);
  begin(solo.game, solo.player, 'butterfly');
  const [butterfly] = butterfliesOf(solo.game);
  assert.ok(butterfly, 'no butterfly');
  return { ...solo, butterfly };
}

/** Flies after it like somebody who sees everything a moment late. */
function pursuer(player: Player, butterfly: Entity, ticksLate = 9) {
  const seen: [number, number, number][] = [];
  return () => {
    care(player.entity);
    const { x, y, z } = butterfly.body;
    seen.push([x, y, z]);
    flyTo(player, seen[Math.max(0, seen.length - 1 - ticksLate)]!);
  };
}

test('a butterfly flutters about above flowers near the bee, where nothing is in its way', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { game, player, entity, butterfly } = startChase({ seed });
    const { world } = game;
    const { x, y, z } = butterfly.body;
    const distance = overGround(butterfly.body, entity.body);
    assert.ok(distance > 110 && distance < 430, `${distance} cm`);
    assert.ok(world.webs.every((web) => Math.hypot(web.x - x, web.z - z) > 180));
    assert.ok(y > world.height(x, z) + 10 && world.water(x, z) < world.height(x, z));
    assert.deepEqual([entity.duty!.part, entity.duty!.foe], ['find', [butterfly.id, Kind.butterfly]]);
    // it sleeps as long as nobody is near
    placeInAir(entity, x + 90, y, z);
    advance(game, 4, [player]);
    assert.equal(butterfly.body.mode, Mode.fly);
    assert.ok(overGround(butterfly.body, { ...butterfly.body, x, z }) > 2, 'it does not stand still in the air');
  }
});

test('a young bee finds it where nobody is dangerous', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { game, player, entity } = startSolo({ seed });
    entity.age = 5;
    begin(game, player, 'butterfly');
    const [{ body }] = butterfliesOf(game) as [Entity];
    assert.equal(GROUNDS[game.world.zone(body.x, body.z)]!.risk, 1);
  }
});

test('it flees in zigzag from whoever comes near, and stays around its flowers', () => {
  const { game, player, entity, butterfly } = startChase();
  const home = { ...butterfly.body };
  let farthest = 0;
  let turns = 0;
  let fastest = 0;
  let side = 0;
  let heading = 0;
  advance(game, 12, [player], () => {
    care(entity);
    const { x, y, z, vx, vz } = butterfly.body;
    // always right behind it
    placeInAir(entity, x - Math.sign(vx || 1) * 18, y, z - Math.sign(vz || 1) * 10);
    farthest = Math.max(farthest, overGround(butterfly.body, home));
    fastest = Math.max(fastest, Math.hypot(vx, vz));
    const turned = Math.sin(Math.atan2(vz, vx) - heading);
    heading = Math.atan2(vz, vx);
    if (Math.abs(turned) > 0.03 && Math.sign(turned) !== side) {
      side = Math.sign(turned);
      turns++;
    }
    return false;
  });
  assert.ok(turns >= 10, `${turns} turns`);
  assert.ok(farthest > 30 && farthest < 190, `${farthest} cm from its flowers`);
  assert.ok(fastest > 25 && fastest < 50, `${fastest} cm per second`);
  assert.equal(entity.duty!.part, 'chase');
});

test('three touches finish the task, and none of them needs a key', () => {
  const solo = startChase();
  const { player, entity, butterfly } = solo;
  const fly = pursuer(player, butterfly);
  playUntilDone(solo, 'butterfly', fly, { seconds: 60 });
  assert.deepEqual(
    touchesOf(player),
    [1, 2, 3].map((n) => [entity.id, n]),
  );
  assert.equal(touchesOf(player).length, BUTTERFLY.touches);
  assert.deepEqual(partsOf(player, 'butterfly').slice(0, 2), ['find', 'chase']);
  assert.ok(!entity.hint, 'there is nothing to press');
});

test('after a touch it darts away, and nobody can touch it again at once', () => {
  const { game, player, entity, butterfly } = startChase();
  const stayOnIt = () => {
    care(entity);
    placeInAir(entity, butterfly.body.x, butterfly.body.y, butterfly.body.z + 1);
    return false;
  };
  advance(game, 0.2, [player], stayOnIt);
  assert.equal(entity.duty!.n, 1);
  assert.ok(Math.hypot(butterfly.body.vx, butterfly.body.vz) > 50, 'it darts');
  advance(game, 0.7, [player], stayOnIt);
  assert.equal(entity.duty!.n, 1);
  advance(game, 0.5, [player], stayOnIt);
  assert.equal(entity.duty!.n, 2);
});

test('it gets tired, so that a slow player reaches it as well', () => {
  const solo = startChase();
  const { player, butterfly } = solo;
  // somebody who sees everything two thirds of a second late
  playUntilDone(solo, 'butterfly', pursuer(player, butterfly, 20), { seconds: 90 });
});

test('a touch counts where the page shows the butterfly, which is a little behind', () => {
  const { game, player, entity, butterfly } = startChase();
  player.client.rtt = 130;
  entity.body.x = butterfly.body.x + 60;
  let wasThere: [number, number, number] = [0, 0, 0];
  const places: [number, number, number][] = [];
  advance(game, 2, [player], () => {
    const { x, y, z } = butterfly.body;
    places.push([x, y, z]);
    return false;
  });
  // it has flown on by more than the reach in this time
  butterfly.body.vx = 75;
  advance(game, 0.2, [player], () => {
    const { x, y, z } = butterfly.body;
    places.push([x, y, z]);
    return false;
  });
  wasThere = places.at(-5)!;
  placeInAir(entity, ...wasThere);
  advance(game, 0.05, [player]);
  assert.equal(entity.duty!.n, 1);
});

test('two who share the task chase the same one, and the touches of both count', () => {
  const { game, both } = startPair();
  const [ada, bora] = both;
  begin(game, ada, 'butterfly');
  advance(game, 0.1, both);
  assert.equal(butterfliesOf(game).length, 1);
  const [butterfly] = butterfliesOf(game) as [Entity];
  assert.deepEqual(
    both.map(({ entity }) => [entity.duty!.goal, entity.duty!.foe![0]]),
    [
      [5, butterfly.id],
      [5, butterfly.id],
    ],
  );
  let turn = 0;
  advance(game, 30, both, () => {
    const catcher = both[turn % 2]!;
    const other = both[(turn + 1) % 2]!;
    for (const { entity } of both) care(entity);
    placeInAir(catcher.entity, butterfly.body.x, butterfly.body.y, butterfly.body.z);
    placeInAir(other.entity, butterfly.body.x + 50, butterfly.body.y, butterfly.body.z);
    turn = touchesOf(ada).length;
    return turn >= 5;
  });
  advance(game, 0.3, both);
  assert.deepEqual(touchesOf(ada), touchesOf(bora));
  assert.equal(new Set(touchesOf(ada).map(([id]) => id)).size, 2);
  for (const player of both) assert.ok(player.messages('done').some(({ k }) => k === 'butterfly'));
});

test('when the task is over it flies off and is gone, also when nobody is near any more', () => {
  const { game, player, entity, butterfly } = startChase();
  game.message(player.client, { t: 'skip' });
  advance(game, 0.2, [player]);
  assert.notEqual(entity.duty?.k, 'butterfly');
  assert.ok(!butterfly.gone, 'it does not vanish before the eyes of the player');
  advance(game, 4, [player]);
  assert.ok(butterfly.gone);

  begin(game, player, 'butterfly');
  const [next] = butterfliesOf(game);
  game.message(player.client, { t: 'dev', tp: [-900, 200, 900], mode: Mode.fly });
  stop(player);
  game.message(player.client, { t: 'skip' });
  advance(game, 0.5, [player]);
  assert.ok(next!.gone);
});

test('a hornet chases one too, which lives outside of the forest', () => {
  const { game, player, entity, butterfly } = startChase({}, Kind.hornet);
  assert.ok(entity.isHornet);
  const fly = pursuer(player, butterfly);
  playUntilDone({ game, player, entity }, 'butterfly', fly, { seconds: 90 });
});

test('there are butterflies by day, in the warm part of the year and when it does not rain', () => {
  const at = (season: number, day: number, sky: 'clear' | 'rain' = 'clear') => {
    const game = createGame({ bees: 0, season, day });
    game.sky.force = sky;
    advance(game, 12);
    return possible(game, game.spawnBot(Kind.bee), 'butterfly');
  };
  assert.ok(at(1.35, 0.5));
  assert.ok(!at(1.35, 0.9), 'at night');
  assert.ok(!at(3.5, 0.5), 'in winter');
  assert.ok(!at(1.35, 0.5, 'rain'), 'in the rain');
});
