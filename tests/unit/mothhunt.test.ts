// Moths at night: they come towards the entrance one after the other, and are caught by a touch before they get in.
import assert from 'node:assert/strict';
import test from 'node:test';
import { possible } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { MOTHS } from '../../shared/scenes.ts';
import { care, flyTo, stop } from './couple.ts';
import { advance, createGame, type Player, placeInAir } from './helpers.ts';
import { begin, partsOf, playUntilDone, type Solo, startPair, startSolo } from './scene-play.ts';

const NIGHT = { season: 1.35, day: 0.9 };
const news = (player: Player) => player.messages('scene').map(({ e }) => e);
/** Those on their way in, without those that have been caught. */
const mothsOf = (game: Game) =>
  game.wild.list.filter(({ animal, state }) => animal.kind === Kind.moth && animal.isGuest && state !== 'leave');

/** The bee hovers where the guards wait, and it is dark. */
function startHunt(setup = {}): Solo {
  const solo = startSolo({ ...NIGHT, ...setup });
  const { game, player, entity } = solo;
  waitAtPost(game, entity);
  advance(game, 1.2, [player]);
  begin(game, player, 'mothhunt');
  return solo;
}

const waitAtPost = (game: Game, entity: Entity) => placeInAir(entity, ...game.world.gate(70));

/** Flies after the moth of the task, and waits where the task says until there is one. */
function guard(game: Game, player: Player) {
  const { entity } = player;
  care(entity);
  const moth = game.byId.get(entity.duty?.foe?.[0] ?? -1);
  if (moth) flyTo(player, [moth.body.x, moth.body.y, moth.body.z]);
  else if (entity.duty?.at) flyTo(player, entity.duty.at.slice(0, 3) as [number, number, number]);
}

test('moths come out of the meadow as soon as somebody guards the entrance', () => {
  const { game, player, entity } = startHunt();
  placeInAir(entity, 0, 120, -200);
  advance(game, 6, [player], () => {
    care(entity);
    return false;
  });
  assert.equal(entity.duty!.part, 'stand');
  assert.equal(mothsOf(game).length, 0);

  waitAtPost(game, entity);
  advance(game, 3, [player], () => mothsOf(game).length > 0);
  const { animal } = mothsOf(game)[0]!;
  const [x, , z] = game.world.gate(0);
  const distance = Math.hypot(animal.body.x - x, animal.body.z - z);
  assert.ok(distance > 240 && distance < 340, `${distance} cm`);
  assert.equal(animal.body.mode, Mode.fly);
  advance(game, 0.1, [player]);
  assert.deepEqual([entity.duty!.part, entity.duty!.foe], ['catch', [animal.id, Kind.moth]]);
});

test('whoever touches enough of them in time has done the task', () => {
  const solo = startHunt();
  const { game, player } = solo;
  let most = 0;
  playUntilDone(solo, 'mothhunt', () => {
    guard(game, player);
    most = Math.max(most, mothsOf(game).length);
  });
  assert.deepEqual(news(player), Array(MOTHS.moths).fill('caught'));
  assert.ok(most <= 2, `${most} at the same time for one guard`);
  assert.equal(partsOf(player, 'mothhunt')[0], 'wait');
  assert.ok(partsOf(player, 'mothhunt').includes('catch'));
});

test('a moth that has been caught flutters off and is gone', () => {
  const { game, player, entity } = startHunt();
  advance(game, 4, [player], () => mothsOf(game).length > 0);
  const [moth] = mothsOf(game);
  placeInAir(entity, moth!.animal.body.x, moth!.animal.body.y, moth!.animal.body.z);
  advance(game, 0.3, [player]);
  assert.equal(entity.duty!.n, 1);
  assert.ok(!moth!.animal.gone);
  const { y } = moth!.animal.body;
  advance(game, 1, [player]);
  assert.ok(moth!.animal.body.y > y + 8, 'up and away');
  advance(game, 2, [player]);
  assert.ok(moth!.animal.gone);
});

test('one that nobody stops gets in and walks about on the comb, and the task goes on', () => {
  const { game, player, entity } = startHunt();
  const isInside = () => news(player).includes('flewin');
  const seconds = advance(game, 50, [player], () => {
    care(entity);
    stop(player);
    // he looks the other way
    placeInAir(entity, 120, 110, -560);
    return isInside();
  });
  assert.ok(seconds > 15 && seconds < 40, `${seconds} s on its way`);
  assert.equal(entity.duty!.k, 'mothhunt');
  assert.equal(entity.duty!.n, 0);
  assert.equal(game.wild.countAlive(Kind.moth), 1);
  assert.ok(possible(game, entity, 'moth'), 'now it is work on the comb');
  const [other] = mothsOf(game);
  assert.ok(other, 'the next one is on its way');
  // not more than two of them because of one task
  advance(game, 60, [player], () => {
    care(entity);
    placeInAir(entity, 120, 110, -560);
    return news(player).filter((e) => e === 'flewin').length >= 3;
  });
  assert.equal(game.wild.countAlive(Kind.moth), 2);
});

test('the moths of the task are nobody else’s work', () => {
  const { game, player, entity } = startHunt();
  advance(game, 4, [player], () => mothsOf(game).length > 0);
  assert.equal(game.wild.countAlive(Kind.moth), 0);
  assert.ok(!possible(game, entity, 'moth'));
  const [moth] = mothsOf(game);
  const { hp } = moth!.animal;
  game.combat.hurt(moth!.animal, 20, entity, 'sting');
  assert.equal(moth!.animal.hp, hp);
});

test('a moth dodges somebody who is right behind it, but not all the time', () => {
  const { game, player, entity } = startHunt();
  advance(game, 4, [player], () => mothsOf(game).length > 0);
  const [moth] = mothsOf(game);
  const { body } = moth!.animal;
  const speeds: number[] = [];
  advance(game, 4, [player], () => {
    care(entity);
    placeInAir(entity, body.x + 7.5, body.y, body.z + 6);
    speeds.push(Math.hypot(body.vx, body.vz));
    return false;
  });
  const fast = speeds.filter((speed) => speed > 28).length / speeds.length;
  assert.ok(fast > 0.08 && fast < 0.45, `${Math.round(fast * 100)} % of the time`);
});

test('two guards get a moth each, and there are more of them', () => {
  const { game, both } = startPair(NIGHT);
  const [ada, bora] = both;
  for (const { entity } of both) waitAtPost(game, entity);
  begin(game, ada, 'mothhunt');
  const { goal } = ada.entity.duty!;
  assert.ok(goal > MOTHS.moths);
  let haveTheirOwn = false;
  const seconds = advance(game, 120, both, () => {
    for (const player of both) guard(game, player);
    const [one, two] = both.map(({ entity }) => entity.duty?.foe?.[0]);
    if (one !== undefined && two !== undefined && one !== two) haveTheirOwn = true;
    return ada.entity.duty?.k !== 'mothhunt';
  });
  assert.ok(seconds < 120);
  assert.ok(haveTheirOwn);
  advance(game, 0.3, both);
  assert.equal(news(ada).filter((e) => e === 'caught').length, goal);
  assert.deepEqual(news(ada), news(bora));
});

test('a guard who flies out to meet a moth goes on with the same one', () => {
  const { game, player, entity } = startHunt();
  advance(game, 4, [player], () => mothsOf(game).length > 0);
  const [moth] = mothsOf(game);
  const { x, y, z } = moth!.animal.body;
  placeInAir(entity, x + 30, y, z + 30);
  advance(game, 0.3, [player]);
  assert.deepEqual([entity.duty!.part, entity.duty!.foe![0]], ['catch', moth!.animal.id]);
  placeInAir(entity, moth!.animal.body.x, moth!.animal.body.y, moth!.animal.body.z);
  advance(game, 0.2, [player]);
  assert.equal(entity.duty!.n, 1);
});

test('when the task is over, those that are still on their way fly off', () => {
  const { game, player } = startHunt();
  advance(game, 4, [player], () => mothsOf(game).length > 0);
  game.message(player.client, { t: 'skip' });
  advance(game, 0.2, [player]);
  assert.equal(mothsOf(game).length, 0);
  advance(game, 4, [player]);
  assert.ok(game.wild.list.every(({ animal }) => animal.kind !== Kind.moth));
});

test('at the nest of the hornets they are after the food of the larvae', () => {
  const { game, player, entity } = startSolo(NIGHT, Kind.hornet);
  placeInAir(entity, 1300, 95, -1050);
  advance(game, 1.2, [player]);
  begin(game, player, 'mothhunt');
  playUntilDone({ game, player, entity }, 'mothhunt', () => guard(game, player), { seconds: 120 });
});

test('it is work for dry and mild nights', () => {
  const at = (season: number, day: number, sky: 'clear' | 'rain' = 'clear') => {
    const game = createGame({ bees: 0, season, day });
    game.sky.force = sky;
    advance(game, 12);
    return possible(game, game.spawnBot(Kind.bee), 'mothhunt');
  };
  assert.ok(at(1.35, 0.9));
  assert.ok(!at(1.35, 0.5), 'by day');
  assert.ok(!at(3.5, 0.9), 'in winter');
  assert.ok(!at(1.35, 0.9, 'rain'), 'in the rain');
});
