// New field: a patch of flowers that no mark leads to. Whoever smells it out flies home and dances, and everybody knows.
import assert from 'node:assert/strict';
import test from 'node:test';
import { possible } from '../../server/duty.ts';
import type { Game } from '../../server/game.ts';
import { Button } from '../../shared/constants.ts';
import { SMELLS } from '../../shared/scenes.ts';
import { GROUNDS } from '../../shared/wild.ts';
import { FLOWERS } from '../../shared/world.ts';
import { care, flyTo, type Place, stop } from './couple.ts';
import { advance, MIDDLE_CELL, type Player, placeInAir } from './helpers.ts';
import { begin, partsOf, playUntilDone, type Solo, standOnCell, startPair, startSolo } from './scene-play.ts';

const news = (player: Player) => player.messages('scene').map(({ e }) => e);
const goalOf = ({ entity }: Player) => entity.duty!.at!.slice(0, 3) as [number, number, number];

function startSearch(setup = {}, age = 22): Solo {
  const solo = startSolo(setup);
  solo.entity.age = age;
  advance(solo.game, 0.1, [solo.player]);
  begin(solo.game, solo.player, 'scout');
  return solo;
}

const openFlowersAround = ({ world }: Game, [x, , z]: readonly number[]) =>
  world.flowers.filter((flower) => world.open[flower.species] && Math.hypot(flower.x - x!, flower.z - z!) < 60);

/** Goes onto the comb and dances there. */
function dance(game: Game, player: Player, tick: number) {
  stop(player);
  if (tick === 0) standOnCell(game, player, MIDDLE_CELL);
  player.input.btn = tick > 5 && tick < 9 ? Button.dance : 0;
}

test('the patch has many open flowers, and it is neither next door nor at the end of the world', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const { game, player, entity } = startSearch({ seed });
    const goal = goalOf(player);
    const flowers = openFlowersAround(game, goal);
    assert.ok(flowers.length >= 8, `seed ${seed}: ${flowers.length} flowers`);
    assert.ok(flowers.some(({ species }) => FLOWERS[species]!.nectar > 0));
    const distance = Math.hypot(goal[0] - entity.body.x, goal[2] - entity.body.z);
    assert.ok(distance > 240 && distance < SMELLS.scout.range, `seed ${seed}: ${distance} cm`);
  }
});

test('a young bee looks for it where nobody lies in wait', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { game, player } = startSearch({ seed }, 5);
    const [x, , z] = goalOf(player);
    assert.equal(GROUNDS[game.world.zone(x, z)]!.risk, 1);
  }
});

test('whoever finds it is the first to drink there, knows the way, and tells it by a dance', () => {
  const solo = startSearch();
  const { game, player, entity } = solo;
  const goal = goalOf(player);
  const flowers = openFlowersAround(game, goal);
  for (const { id } of flowers) game.flora.nectar[id] = 0;
  let homeTick = 0;
  playUntilDone(solo, 'scout', () => {
    const { part } = entity.duty!;
    if (part === 'seek') flyTo(player, [goal[0], goal[1] + 20, goal[2]] as Place);
    else dance(game, player, homeTick++);
  });
  assert.deepEqual(news(player), ['discovered']);
  assert.deepEqual(partsOf(player, 'scout'), ['seek', 'home', 'dance']);
  assert.ok(Math.hypot(entity.site!.x - goal[0], entity.site!.z - goal[2]) < 1);
  for (const { id, species } of flowers) if (FLOWERS[species]!.nectar) assert.ok(game.flora.nectar[id]! > 0.5);
});

test('a dance about an older place does not count', () => {
  const { game, player, entity } = startSearch();
  entity.site = { x: 200, z: -300, sp: 0, q: 9 };
  let tick = 0;
  advance(game, 20, [player], () => {
    care(entity);
    dance(game, player, tick++);
  });
  assert.ok(entity.stat.dance! > 0);
  assert.deepEqual([entity.duty!.k, entity.duty!.n, entity.duty!.part], ['scout', 0, 'seek']);
});

test('of two the finder dances and the other one watches, and nobody waits for somebody who has left', () => {
  const { game, both } = startPair();
  const [ada, bora] = both;
  begin(game, ada, 'scout');
  const [x, y, z] = goalOf(ada);
  const hover = () => {
    for (const { entity } of both) care(entity);
    placeInAir(bora.entity, x, y + 20, z);
  };
  advance(game, 0.3, both, () => void hover());
  assert.deepEqual([ada.entity.duty!.part, bora.entity.duty!.part], ['watch', 'home']);
  assert.equal(ada.entity.duty!.foe![0], bora.entity.id);
  bora.leave();
  advance(game, 1.5, [ada], () => void care(ada.entity));
  assert.deepEqual([ada.entity.duty!.k, ada.entity.duty!.part], ['scout', 'home']);
  assert.ok(Math.hypot(ada.entity.site!.x - x, ada.entity.site!.z - z) < 1);
});

test('it takes a dry day, and a mild one of the winter will do', () => {
  const at = (season: number, day: number, rain = 0) => {
    const { game, player, entity } = startSolo({ season, day });
    advance(game, 1, [player]);
    game.sky.rain = rain;
    return possible(game, entity, 'scout');
  };
  assert.deepEqual([at(0.8, 0.4), at(1.5, 0.4), at(3.4, 0.45)], [true, true, true]);
  assert.deepEqual([at(1.5, 0.95), at(1.5, 0.4, 0.6)], [false, false]);
});
