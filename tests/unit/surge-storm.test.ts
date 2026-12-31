// The surge of royal jelly, and the storm front that closes in on the hive.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { payHaul } from '../../server/acts/haul.ts';
import { chargeSurge } from '../../server/acts/surge.ts';
import { Kind } from '../../shared/constants.ts';
import { HAUL_FULL, haulXp } from '../../shared/haul.ts';
import { frontRadius, STORM, STORM_SECONDS } from '../../shared/storm.ts';
import { SURGE } from '../../shared/surge.ts';
import { HIVE } from '../../shared/world.ts';
import { advance, createGame, Player } from './helpers.ts';

const LESSONS_DONE = 3;

/** A forager that has finished its lessons. */
function addForager(game: ReturnType<typeof createGame>) {
  const player = new Player(game).join({ kind: Kind.bee });
  advance(game, 0.2, [player]);
  const { entity } = player;
  game.emerge(entity);
  entity.owner!.profile.meta.taught = LESSONS_DONE;
  Object.assign(entity, { age: 22, energy: 90, hp: 100, heat: 37, trait: '', perks: [] });
  return player;
}

function start() {
  const game = createGame({ bees: 0 });
  const player = addForager(game);
  return { game, player, entity: player.entity };
}

/** Holds a player in the air at a distance from the hive. */
function holdOutside({ entity }: Player, game: ReturnType<typeof createGame>, distance: number) {
  const x = HIVE.x + distance;
  Object.assign(entity.body, { x, y: game.world.height(x, HIVE.z) + 60, z: HIVE.z, vx: 0, vy: 0, vz: 0 });
  entity.inside = 0;
}

function fill(player: Player) {
  for (let i = 0; i < SURGE.tasks; i++) chargeSurge(player.entity);
}

test('a drop of royal jelly is ready after some tasks, and only one at a time', () => {
  const { game, player, entity } = start();
  for (let i = 1; i <= SURGE.tasks + 2; i++) {
    chargeSurge(entity);
    assert.equal(entity.surge, Math.min(i, SURGE.tasks));
  }
  advance(game, 0.1, [player]);
  assert.equal(player.lastMessage('surge').n, SURGE.tasks);
});

test('the surge is taken with a message, works for a while and has to be earned again', () => {
  const { game, player, entity } = start();
  game.message(player.client, { t: 'surge' });
  assert.equal(entity.surgeSeconds, 0, 'nothing was earned yet');

  fill(player);
  game.message(player.client, { t: 'surge' });
  assert.equal(entity.surge, 0);
  assert.equal(entity.surgeSeconds, SURGE.seconds);
  chargeSurge(entity);
  assert.equal(entity.surge, 0, 'nothing is collected during the surge');

  entity.hp = 100;
  game.combat.hurt(entity, 20, null, 'hornet');
  assert.ok(Math.abs(100 - entity.hp - 20 * SURGE.damage) < 0.01);

  advance(game, SURGE.seconds + 1, [player]);
  assert.equal(entity.surgeSeconds, 0);
});

test('a wounded player cannot take the drop, and keeps it', () => {
  const { game, player, entity } = start();
  fill(player);
  game.combat.hurt(entity, 500, null, 'hornet');
  game.message(player.client, { t: 'surge' });
  assert.equal(entity.surgeSeconds, 0);
  assert.equal(entity.surge, SURGE.tasks);
});

test('others nearby see the surge', () => {
  const { game, player } = start();
  const viewer = addForager(game);
  Object.assign(viewer.entity.body, { ...player.entity.body });
  fill(player);
  game.message(player.client, { t: 'surge' });
  advance(game, 0.2, [player, viewer]);
  assert.equal(viewer.lastMessage('glow').id, player.entity.id);
});

test('the front waits, closes in and stops before the hive', () => {
  assert.equal(frontRadius(STORM_SECONDS), STORM.far);
  assert.equal(frontRadius(STORM_SECONDS - STORM.warning), STORM.far);
  assert.equal(frontRadius(STORM.last), STORM.near);
  assert.equal(frontRadius(0), STORM.near);
  let before: number = STORM.far;
  for (let left = STORM_SECONDS; left >= 0; left--) {
    assert.ok(frontRadius(left) <= before);
    before = frontRadius(left);
  }
});

test('the storm hurts outside, but it never kills, and it is lost when nobody comes home', () => {
  const { game, player, entity } = start();
  game.events.start('storm');
  const stayOutside = () => {
    holdOutside(player, game, 1500);
    entity.energy = 90;
    entity.heat = 37;
  };
  advance(game, STORM.warning - 2, [player], () => void stayOutside());
  assert.equal(player.messages('caught').length, 0, 'the warning comes first');
  assert.ok(entity.hp > 90);

  let lowest = 100;
  advance(game, STORM_SECONDS, [player], () => {
    stayOutside();
    lowest = Math.min(lowest, entity.hp);
    return player.messages('evend').length > 0;
  });
  assert.ok(player.messages('caught').length > 0);
  assert.ok(lowest <= STORM.floor + 5, `${lowest}`);
  assert.ok(lowest >= STORM.floor - 5, `${lowest}`);
  assert.ok(entity.alive);
  assert.equal(player.lastMessage('evend').ok, 0);
});

test('whoever is at home is rewarded, and the storm ends early when all are', () => {
  const { game, player, entity } = start();
  game.events.start('storm');
  assert.ok(entity.inside > 0.5, 'a new bee starts in the hive');
  const begin = game.time;
  advance(game, STORM_SECONDS, [player], () => player.messages('evend').length > 0);
  const end = player.lastMessage('evend');
  assert.equal(end.ok, 1);
  assert.equal(end.mine, 1);
  assert.ok(game.time - begin < STORM_SECONDS / 2);
});

test('beginners are spared', () => {
  const { game, player, entity } = start();
  entity.owner!.profile.meta.taught = 0;
  game.events.start('storm');
  advance(game, STORM_SECONDS - 5, [player], () => {
    holdOutside(player, game, 1500);
    entity.energy = 90;
    entity.heat = 37;
  });
  assert.equal(player.messages('caught').length, 0);
  assert.ok(entity.hp > 60, `${entity.hp}`);
});

test('a flight is worth double until the storm is over', () => {
  const { game, entity } = start();
  const flowers = Array.from({ length: HAUL_FULL }, (_, index) => index);
  const pay = () => {
    const gained: number[] = [];
    const { gain } = game;
    game.gain = (_entity, _job, xp) => void gained.push(xp);
    entity.haul = [...flowers];
    payHaul(game, entity);
    game.gain = gain;
    return gained[0];
  };
  assert.equal(pay(), haulXp(HAUL_FULL));
  game.events.start('storm');
  assert.equal(pay(), haulXp(HAUL_FULL) * STORM.haul);
});

test('the sky darkens with the front, and rain follows', () => {
  const { game, player } = start();
  game.sky.force = null;
  game.events.start('storm');
  advance(game, 1, [player]);
  assert.equal(game.sky.name, 'front');
  advance(game, STORM_SECONDS, [player], () => player.messages('evend').length > 0);
  advance(game, 1, [player]);
  assert.equal(game.sky.name, 'rain');
});
