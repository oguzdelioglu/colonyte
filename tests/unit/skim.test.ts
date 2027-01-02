// Flight over the lake: six rings low above the water, in a lane through the reeds. It is work for grown bees.
import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseTask } from '../../server/duty/choice.ts';
import { possible } from '../../server/duty.ts';
import { Mode } from '../../shared/actions.ts';
import { RINGS, ringAt } from '../../shared/rings.ts';
import { distanceToLane, Hit, LANE, lanePoint, POND, type Prim, type Reed, Surface } from '../../shared/world.ts';
import { care, flyTo, type Place } from './couple.ts';
import { advance, createGame, placeInAir } from './helpers.ts';
import { startSolo } from './scene-play.ts';

const { world } = createGame({ bees: 0 });
const rings = Array.from({ length: RINGS.skim! }, (_, index) => ringAt(world, 'skim', index));
const surface = new Hit();
/** A bee needs this much around its middle, in cm. */
const BODY = 0.8;

const reeds = world.prims.filter(({ draw }) => draw?.type === 'reed');
/** A point of a reed, at a height above the water. */
function pointOf({ draw }: Prim, above: number): [x: number, y: number, z: number] {
  const { ax, ay, az, bx, by, bz } = draw as unknown as Reed;
  const share = (POND.level + above - ay) / (by - ay);
  return [ax + (bx - ax) * share, POND.level + above, az + (bz - az) * share];
}

/** Gives the flight to somebody who hovers over the middle of the lake. */
function startFlight(setup = {}) {
  const solo = startSolo({ wild: false, ...setup });
  const { game, player, entity } = solo;
  placeInAir(entity, POND.x, POND.level + 60, POND.z);
  advance(game, 0.2, [player]);
  game.message(player.client, { t: 'dev', duty: 'skim' });
  assert.equal(entity.duty!.k, 'skim');
  return solo;
}

test('the rings lie low over the water, one after the other around the lake', () => {
  for (const [index, [x, y, z, r]] of rings.entries()) {
    assert.ok(world.water(x, z) === POND.level, `ring ${index} lies over the lake`);
    assert.ok(y - POND.level > 5 && y - POND.level < 8 && r > 7);
    if (index === 0) continue;
    const [beforeX, , beforeZ] = rings[index - 1]!;
    const step = Math.hypot(x - beforeX, z - beforeZ);
    assert.ok(step > 90 && step < 220, `${step} cm before ring ${index}`);
  }
});

test('the middle of each ring is free, and so is a way from ring to ring', () => {
  for (const [index, [x, y, z]] of rings.entries()) {
    assert.ok(world.nearest(x, y, z, surface).d > 3, `ring ${index}: ${surface.d} cm`);
    const [nextX, nextY, nextZ] = rings[Math.min(index + 1, rings.length - 1)]!;
    for (let share = 0; share <= 1; share += 0.02) {
      const at = [x + (nextX - x) * share, y + (nextY - y) * share, z + (nextZ - z) * share] as const;
      assert.ok(world.nearest(...at, surface).d > BODY, `${Math.round(share * 100)} % after ring ${index}`);
    }
  }
});

test('reeds stand on both sides of the way, and none of them in it', () => {
  for (let i = 1; i < LANE.points; i++) {
    const [ax, az] = lanePoint(i - 1);
    const [bx, bz] = lanePoint(i);
    const length = Math.hypot(bx - ax, bz - az);
    const sides = [0, 0];
    for (const reed of reeds) {
      const [x, , z] = pointOf(reed, 6);
      const along = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / length;
      const aside = ((x - ax) * (bz - az) - (z - az) * (bx - ax)) / length;
      if (along > 0 && along < length && Math.abs(aside) < 35) sides[aside > 0 ? 1 : 0]!++;
    }
    assert.ok(Math.min(...sides) >= 8, `stretch ${i}: ${sides} reeds`);
  }
  for (const reed of reeds)
    for (const above of [1, 7, 15, 30]) {
      const [x, , z] = pointOf(reed, above);
      assert.ok(distanceToLane(x, z) > LANE.halfWidth - 0.5, `${above} cm above the water`);
    }
});

test('a reed stands in the lake and not on a leaf, and the camera looks past it', () => {
  const leaves = world.prims.filter(({ draw }) => draw?.type === 'lily');
  for (const reed of reeds) {
    const [x, , z] = pointOf(reed, 0);
    assert.ok(world.height(x, z) < POND.level - 4);
    assert.ok(leaves.every(({ draw }) => Math.hypot(x - draw!.cx, z - draw!.cz) > draw!.r));
    const middle = pointOf(reed, 20);
    assert.equal(world.nearest(...middle, surface).tag, Surface.reed);
    assert.ok(surface.d < 0);
    assert.notEqual(world.nearest(...middle, surface, Surface.flower).tag, Surface.reed);
  }
});

test('nobody flies through a reed', () => {
  const { game, player, entity } = startSolo({ wild: false });
  for (const reed of reeds.slice(0, 12)) {
    const [x, y, z] = pointOf(reed, 20);
    placeInAir(entity, x + 12, y, z + 5);
    advance(game, 0.1, [player]);
    let nearest = Number.POSITIVE_INFINITY;
    advance(game, 1, [player], () => {
      care(entity);
      flyTo(player, [x - 12, y, z - 5]);
      const { body } = entity;
      nearest = Math.min(nearest, game.world.nearest(body.x, body.y, body.z, surface).d);
      return false;
    });
    assert.ok(nearest > 0.1 && nearest < 1, `${nearest} cm`);
  }
});

test('whoever walks down a reed floats on the water and does not dive', () => {
  const { game, player, entity } = startSolo({ wild: false });
  const [x, y, z] = pointOf(reeds[0]!, 3);
  Object.assign(entity.body, { x: x + 0.98, y, z, nx: 1, ny: 0, nz: 0, mode: Mode.walk, vx: 0, vy: 0, vz: 0 });
  advance(game, 0.2, [player]);
  assert.deepEqual([entity.body.mode, entity.body.tag], [Mode.walk, Surface.reed]);
  Object.assign(player.input, { wx: 0, wy: -1, wz: 0 });
  let lowest = y;
  let hasFloated = false;
  advance(game, 4, [player], () => {
    care(entity);
    lowest = Math.min(lowest, entity.body.y);
    hasFloated ||= entity.body.swim > 0;
    return hasFloated;
  });
  assert.ok(hasFloated);
  assert.ok(lowest > POND.level - 0.5, `${lowest - POND.level} cm`);
});

test('whoever flies low through all rings has done it, and the wings stay dry', () => {
  const { game, player, entity } = startFlight();
  const seconds = advance(game, 60, [player], () => {
    care(entity);
    const { k, n } = entity.duty!;
    if (k !== 'skim') return true;
    flyTo(player, rings[Math.floor(n)]!.slice(0, 3) as unknown as Place);
    assert.equal(entity.body.swim, 0);
    assert.equal(entity.body.mode, Mode.fly);
    return false;
  });
  assert.ok(seconds < 40, `${seconds} s`);
  advance(game, 0.2, [player]);
  assert.ok(player.messages('done').some(({ k }) => k === 'skim'));
});

test('high above the water nothing counts', () => {
  const { game, player, entity } = startFlight();
  for (const [x, y, z] of rings) {
    placeInAir(entity, x, y + 20, z);
    advance(game, 0.2, [player], () => void care(entity));
  }
  assert.deepEqual([entity.duty!.k, entity.duty!.n], ['skim', 0]);
});

test('it is possible by day and by the light of the moon, but not in the rain', () => {
  const { game, player, entity } = startSolo({ day: 0.95 });
  advance(game, 1, [player]);
  assert.ok(possible(game, entity, 'skim'));
  game.sky.rain = 0.6;
  assert.ok(!possible(game, entity, 'skim'));
});

test('a young bee is never sent over the water or to a web', () => {
  const { game, player, entity } = startSolo({ season: 1.35, day: 0.4 });
  advance(game, 1, [player]);
  const choose = () => Array.from({ length: 400 }, () => chooseTask(game, entity, '').name);
  entity.age = 22;
  const grown = choose();
  assert.ok(grown.includes('skim') && grown.includes('cobweb'));
  entity.age = 6;
  const young = choose();
  assert.ok(!young.includes('skim') && !young.includes('cobweb'));
  assert.ok(young.includes('scout') || young.includes('stray'));
});
