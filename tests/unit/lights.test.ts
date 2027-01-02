// Way of lights: at night one light after the other leads to a flower that is full of nectar.
import assert from 'node:assert/strict';
import test from 'node:test';
import { possible } from '../../server/duty.ts';
import { ROOM } from '../../server/game/open-air.ts';
import { LIGHTS } from '../../shared/scenes.ts';
import { GROUNDS } from '../../shared/wild.ts';
import { FLOWERS, Hit } from '../../shared/world.ts';
import { care, flyTo, type Place } from './couple.ts';
import { advance, type Player, placeInAir, standOnFlower } from './helpers.ts';
import { begin, partsOf, playUntilDone, type Solo, startPair, startSolo } from './scene-play.ts';

const NIGHT = { season: 1.35, day: 0.9 };
const news = (player: Player) => player.messages('scene').map(({ e }) => e);
const placeOf = ({ entity }: Player) => entity.duty!.at!.slice(0, 3) as [number, number, number];

function startWay(setup = {}): Solo {
  const solo = startSolo({ ...NIGHT, ...setup });
  advance(solo.game, 1.2, [solo.player]);
  begin(solo.game, solo.player, 'lights');
  return solo;
}

/** All places of the way, in turn, and the number of the flower. */
function walkTheWay({ game, player, entity }: Solo): { lights: Place[]; flower: number } {
  const lights: Place[] = [];
  while (entity.duty!.part === 'follow') {
    const place = placeOf(player);
    lights.push(place);
    placeInAir(entity, ...place);
    advance(game, 0.1, [player]);
  }
  const [x, , z] = placeOf(player);
  const flower = game.world.flowers.find((one) => Math.hypot(one.x - x, one.z - z) < 0.2)!.id;
  return { lights, flower };
}

test('the lights hang in free places between the bee and a flower, nowhere near a web', () => {
  const surface = new Hit();
  for (let seed = 1; seed <= 8; seed++) {
    const solo = startWay({ seed });
    const { world } = solo.game;
    const { x, y, z } = solo.entity.body;
    const { lights, flower } = walkTheWay(solo);
    const goal = world.flowers[flower]!;
    assert.equal(lights.length, LIGHTS.lights);
    const way = [[x, y, z] as const, ...lights, [goal.x, goal.y, goal.z] as const];
    for (const [index, [lightX, lightY, lightZ]] of lights.entries()) {
      const where = `seed ${seed}, light ${index}`;
      assert.ok(world.nearest(lightX, lightY, lightZ, surface).d >= ROOM - 0.1, `no room: ${where}`);
      assert.ok(lightY > world.water(lightX, lightZ) + 10, `in the water: ${where}`);
      assert.ok(
        world.webs.every((web) => Math.hypot(web.x - lightX, web.z - lightZ) > 50),
        `beside a web: ${where}`,
      );
      const [beforeX, , beforeZ] = way[index]!;
      const step = Math.hypot(lightX - beforeX, lightZ - beforeZ);
      assert.ok(step > 25 && step < 130, `${step} cm: ${where}`);
    }
    assert.ok(FLOWERS[goal.species]!.nectar > 0 && world.open[goal.species]);
    assert.ok(Math.hypot(goal.x - x, goal.z - z) > 250);
  }
});

test('somebody who flies from light to light and lands on the flower has done the task', () => {
  const solo = startWay();
  const { game, player, entity } = solo;
  const surface = new Hit();
  let flower = -1;
  const seconds = playUntilDone(solo, 'lights', () => {
    const [x, y, z] = placeOf(player);
    if (entity.duty!.part === 'follow') {
      // like somebody who looks where they fly
      const isClose = game.world.nearest(entity.body.x, entity.body.y, entity.body.z, surface).d < 8;
      flyTo(player, [x, y + (isClose ? 25 : 4), z]);
      return;
    }
    // the next task may have begun already
    const goal = game.world.flowers.find((one) => Math.hypot(one.x - x, one.z - z) < 0.2);
    if (entity.duty!.part !== 'land' || !goal) return;
    flower = goal.id;
    game.flora.nectar[flower] = 0;
    standOnFlower(entity, goal);
  });
  assert.ok(seconds < 30, `${seconds} s`);
  assert.deepEqual(news(player), [...Array(LIGHTS.lights).fill('lit'), 'bloomed']);
  assert.deepEqual(
    player.messages('scene').flatMap(({ n }) => (n ? [n] : [])),
    [1, 2, 3, 4, 5],
  );
  assert.deepEqual(partsOf(player, 'lights'), ['follow', 'land']);
  assert.ok(game.flora.nectar[flower]! > 0.5, 'the flower is full');
});

test('a young bee is led to a harmless field', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const solo = startSolo({ ...NIGHT, seed });
    solo.entity.age = 5;
    advance(solo.game, 1.2, [solo.player]);
    begin(solo.game, solo.player, 'lights');
    const { flower } = walkTheWay(solo);
    assert.equal(GROUNDS[solo.game.world.flowers[flower]!.zone]!.risk, 1);
  }
});

test('the way begins at the entrance for somebody who is still inside', () => {
  const { game, player, entity } = startSolo(NIGHT);
  placeInAir(entity, 8, game.world.hiveY - 10, -690);
  advance(game, 1.2, [player]);
  assert.ok(entity.inside > 0.5);
  begin(game, player, 'lights');
  const [x, y, z] = entity.duty!.at!;
  const [doorX, doorY, doorZ] = game.world.gate(0);
  assert.ok(z > doorZ + 20, 'in front of the entrance, not behind the tree');
  assert.ok(Math.hypot(x - doorX, z - doorZ) < 130);
  assert.ok(Math.abs(y - doorY) < 45, 'about as high as the entrance');
});

test('for two it is one way, and the lights count for whoever comes first', () => {
  const { game, both } = startPair(NIGHT);
  const [ada, bora] = both;
  begin(game, ada, 'lights');
  advance(game, 0.1, both);
  assert.deepEqual(ada.entity.duty!.at, bora.entity.duty!.at);
  assert.equal(ada.entity.duty!.goal, LIGHTS.lights + 1);
  for (const first of [ada, bora, ada]) {
    for (const { entity } of both) care(entity);
    placeInAir(first.entity, ...placeOf(first));
    advance(game, 0.2, both);
  }
  assert.deepEqual([ada.entity.duty!.n, bora.entity.duty!.n], [3, 3]);
  advance(game, 0.2, both);
  const lit = bora.messages('scene').filter(({ e }) => e === 'lit');
  assert.deepEqual(
    lit.map(({ id }) => id),
    [ada.entity.id, bora.entity.id, ada.entity.id],
  );
});

test('there is the task only at night, when it is dry and mild and flowers are open', () => {
  const at = (season: number, day: number, rain = 0) => {
    const { game, player, entity } = startSolo({ season, day });
    advance(game, 1, [player]);
    game.sky.rain = rain;
    return possible(game, entity, 'lights');
  };
  assert.ok(at(1.35, 0.9));
  assert.ok(!at(1.35, 0.4), 'by day');
  assert.ok(!at(1.35, 0.9, 0.6), 'in the rain');
  assert.ok(!at(3.4, 0.9), 'in winter');
});
