// Kinds of tasks, urgent tasks, resting and the assisted attack.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Brain } from '../../server/bots.ts';
import { adopt, type Duty, force, nextDuty, skip } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { HUNGER_FLOOR } from '../../server/life.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { ringAt } from '../../shared/rings.ts';
import { REST } from '../../shared/rules.ts';
import { HIVE, Hit, POND, type World } from '../../shared/world.ts';
import {
  advance,
  createGame,
  faceTowards,
  type GameSetup,
  MIDDLE_CELL,
  Player,
  placeInAir,
  soilCellsAround,
} from './helpers.ts';

/** Step of a task that is not a lesson. */
const NO_LESSON = 99;
/** Height of a standing bee above the ground. */
const STANDING_HEIGHT = 0.38;
/** An open, flat spot in the meadow. */
const MEADOW = { x: 160, z: -330 };

/** A player whose bee has already left its cell. */
function start(setup: GameSetup = {}) {
  const game = createGame({ bees: 4, ...setup });
  const player = new Player(game).join();
  const bee = player.entity;
  game.emerge(bee);
  return { game, player, bee };
}
/** Puts a bee on the ground. */
function sitDown(game: Game, bee: Entity, { x, z } = MEADOW) {
  Object.assign(bee.body, {
    x,
    z,
    y: game.world.height(x, z) + STANDING_HEIGHT,
    vx: 0,
    vy: 0,
    vz: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    hx: 0,
    hy: 0,
    hz: -1,
    mode: Mode.walk,
    tag: 0,
    ref: 0,
    air: 0,
  });
}
function assertRingIsFree(world: World, flight: string, index: number) {
  const [x, y, z] = ringAt(world, flight, index);
  assert.ok(world.nearest(x, y, z, new Hit()).d > 6, `ring ${index} touches a surface`);
}

test('orientation flight: the lesson ends after four rings in order', () => {
  const { game, player, bee } = start();
  force(game, bee, 'orient');
  assert.equal(bee.duty!.step, 2);
  advance(game, 0.1, [player]);
  for (let index = 0; index < 4; index++) {
    assert.equal(bee.duty!.k, 'orient');
    const [x, y, z] = ringAt(game.world, 'orient', index);
    assert.ok(Math.abs(bee.duty!.n - index) < 1e-6);
    placeInAir(bee, x, y, z);
    Object.assign(bee, { energy: 90, heat: 37 });
    advance(game, 0.1, [player]);
  }
  assert.deepEqual([bee.duty!.k, bee.duty!.step], ['sip', 3]);
  const done = player.lastMessage('done');
  assert.equal(done.k, 'orient');
  assert.ok(done.total >= 1);
  for (let index = 0; index < 4; index++) assertRingIsFree(game.world, 'orient', index);
});

test('patrol and scouting: no ring is inside the tree, arriving finishes the task', () => {
  const { game, player, bee } = start();
  for (let index = 0; index < 5; index++) assertRingIsFree(game.world, 'patrol', index);
  force(game, bee, 'visit');
  const place = bee.duty!.at!;
  assert.equal(place.length, 4);
  placeInAir(bee, place[0], place[1], place[2]);
  Object.assign(bee, { energy: 90, heat: 37 });
  advance(game, 0.2, [player]);
  assert.equal(player.lastMessage('done').k, 'visit');
  assert.equal(player.lastMessage('done').zone, 4);
  assert.notEqual(bee.duty!.k, 'visit');
});

test('tasks vary: the same work never comes twice in a row', () => {
  const { game, bee } = start({ bees: 8 });
  const given = new Set<string>();
  for (const age of [1, 6, 14, 19, 30]) {
    let previous = '';
    for (let i = 0; i < 60; i++) {
      bee.age = age;
      bee.duty = { ...bee.duty!, step: NO_LESSON, left: undefined };
      nextDuty(game, bee);
      assert.notEqual(bee.duty!.k, previous, `age ${age}`);
      previous = bee.duty!.k;
      given.add(previous);
    }
  }
  for (const lessonOnly of ['orient', 'emerge']) assert.ok(!given.has(lessonOnly));
  assert.ok(given.size >= 14, [...given].join(' '));
});

test('a player can ask for another task, but not in the cell and not in quick succession', () => {
  const game = createGame({ bees: 4 });
  const player = new Player(game).join();
  const bee = player.entity;
  const askForAnother = () => game.message(player.client, { t: 'skip' });
  assert.equal(skip(game, bee), false);
  game.emerge(bee);
  bee.duty = { k: 'nectar', goal: 24, n: 3, job: 'forager', step: NO_LESSON };
  askForAnother();
  const second = bee.duty!.k;
  assert.notEqual(second, 'nectar');
  askForAnother();
  assert.equal(bee.duty!.k, second, 'a request right after another one is ignored');
  advance(game, 5, [player]);
  const later = bee.duty!.k;
  askForAnother();
  assert.notEqual(bee.duty!.k, later);
});

test('urgent task: a hurt bee interrupts, after the rescue the old work goes on', () => {
  const { game, player, bee } = start({ bees: 6 });
  bee.owner!.profile.meta.lives = 1;
  bee.age = 6;
  bee.duty = { k: 'feed', goal: 4, n: 1, job: 'nurse', step: NO_LESSON };
  const hurtBee = game.entities.find((other) => other.bot && other.isBee)!;
  game.stand(bee, game.world.cell(MIDDLE_CELL));
  game.stand(hurtBee, game.world.cell(MIDDLE_CELL + 2));
  game.combat.hurt(hurtBee, 500, null, 'frog');
  advance(game, 1.6, [player]);
  assert.equal(bee.duty!.k, 'rescue');
  assert.equal(bee.duty!.who, hurtBee.id);
  assert.ok(player.lastMessage('duty').at);

  faceTowards(bee, hurtBee);
  game.acts.resolve(bee);
  assert.equal(bee.hint, Hint.rescue);
  player.input.btn = Button.use;
  advance(game, 6, [player], () => hurtBee.hp > 0);
  assert.ok(hurtBee.hp > 0);
  advance(game, 0.2, [player]);
  assert.equal(player.lastMessage('done').k, 'rescue');
  assert.deepEqual([bee.duty!.k, Math.floor(bee.duty!.n)], ['feed', 1]);
});

test('urgent task: a hornet at the hive calls for defence, once it is gone the call ends', () => {
  const { game, player, bee } = start({ bees: 3 });
  bee.owner!.profile.meta.lives = 1;
  bee.age = 19;
  bee.duty = { k: 'guard', goal: 20, n: 5, job: 'guard', step: NO_LESSON };
  const hornet = game.spawnBot(Kind.hornet);
  placeInAir(hornet, HIVE.x + 20, game.world.hiveY, HIVE.z + 130);
  placeInAir(bee, HIVE.x - 40, game.world.hiveY, HIVE.z + 150);
  Object.assign(bee, { energy: 90, heat: 37 });
  game.combat.alarm(hornet.body.x, hornet.body.y, hornet.body.z, null);
  advance(game, 1.2, [player]);
  assert.equal(bee.duty!.k, 'defend');
  assert.equal(bee.duty!.who, hornet.id);

  game.remove(hornet);
  advance(game, 1.6, [player]);
  assert.equal(bee.duty!.k, 'guard');
  assert.ok(bee.duty!.n >= 5);
  assert.equal(player.lastMessage('calm').k, 'defend');
});

test('old saves: a lesson goes on at its new position in the order, an urgent task is not kept', () => {
  const { bee } = start();
  const load = (duty: Duty) => {
    bee.duty = duty;
    adopt(bee);
    return bee.duty;
  };
  const sip = load({ k: 'sip', goal: 2, n: 1, job: 'forager', step: 6 })!;
  assert.deepEqual([sip.step, sip.n], [3, 1]);
  assert.equal(load({ k: 'nectar', goal: 6, n: 2, job: 'forager', step: 7 })!.step, 4);
  assert.equal(load({ k: 'feed', goal: 2, n: 0, job: 'nurse', step: 4 })!.step, 7);
  const interrupted: Duty = { k: 'clean', goal: 4, n: 2, job: 'cleaner', step: NO_LESSON };
  const rescue: Duty = { k: 'rescue', goal: 1, n: 0, job: 'nurse', step: NO_LESSON, who: 5, ttl: 9, back: interrupted };
  assert.deepEqual(load(rescue), interrupted);
});

test('a bee without energy lands, rests and can fly again after half a minute', () => {
  const { game, player, bee } = start({ bees: 2 });
  sitDown(game, bee);
  Object.assign(bee, { energy: 0, hp: 60, heat: 34 });
  advance(game, 0.4, [player]);
  assert.equal(bee.hint, Hint.rest);
  player.input.btn = Button.use;
  const seconds = advance(game, 60, [player], () => bee.energy >= REST - 0.6);
  assert.ok(seconds > 18 && seconds < 34, `${seconds.toFixed(0)} s`);
  assert.ok(bee.hp >= 50);
  advance(game, 1, [player]);
  assert.ok(bee.energy <= REST + 1, 'resting does not replace a meal');
  player.input.btn = 0;
  advance(game, 0.5, [player]);
  assert.notEqual(bee.hint, Hint.rest);
  console.log(`   rested for ${seconds.toFixed(0)} s`);
});

test('drinking water gives strength too', () => {
  const { game, player, bee } = start({ bees: 1 });
  const { world } = game;
  /** The first dry spot when walking east from the middle of the pond. */
  const findShore = () => {
    for (let distance = 60; distance < 430; distance += 4) {
      const x = POND.x + distance;
      if (world.height(x, POND.z) > POND.level + 0.15) return { x, z: POND.z };
    }
    return { x: POND.x, z: POND.z };
  };
  const shore = findShore();
  sitDown(game, bee, shore);
  bee.body.y = Math.max(world.height(shore.x, shore.z), POND.level) + STANDING_HEIGHT;
  Object.assign(bee, { energy: 10, water: 0, heat: 35 });
  advance(game, 0.3, [player]);
  assert.equal(bee.hint, Hint.water, `height above the water ${(bee.body.y - POND.level).toFixed(2)}`);
  player.input.btn = Button.use;
  advance(game, 8, [player]);
  assert.ok(bee.energy > 26, `${bee.energy.toFixed(0)}`);
  assert.ok(bee.water > 0.9);
});

test('hunger wears a player down but does not kill', () => {
  const { game, player, bee } = start({ bees: 1 });
  sitDown(game, bee);
  Object.assign(bee, { energy: 0, hp: 40 });
  advance(game, 150, [player], () => {
    bee.energy = 0;
    bee.heat = 34;
    return !bee.isOnFeet;
  });
  assert.ok(bee.isOnFeet && bee.hp >= HUNGER_FLOOR - 1 && bee.hp <= HUNGER_FLOOR + 1.5, `health ${bee.hp.toFixed(1)}`);
});

test('holding the attack key stings a hornet in reach again and again', () => {
  const { game, player, bee } = start({ bees: 1 });
  const hornet = game.spawnBot(Kind.hornet);
  hornet.bot = new Brain(game, hornet, 'idle');
  const { x, z } = MEADOW;
  const flightHeight = game.world.height(x, z) + 60;
  player.input.btn = Button.attack;
  advance(game, 5, [player], () => {
    placeInAir(bee, x, flightHeight, z);
    placeInAir(hornet, x, bee.body.y, z - 3.4);
    bee.energy = 90;
    hornet.hp = Math.max(hornet.hp, 60);
  });
  const hits = player.messages('hit').length;
  assert.ok(hits >= 4, `${hits} hits`);
  const lastHit = player.lastMessage('hit');
  assert.equal(lastHit.id, hornet.id);
  assert.ok(lastHit.hp > 0 && lastHit.d > 0);

  const moveHornetAway = (): undefined => {
    placeInAir(bee, x, flightHeight, z);
    placeInAir(hornet, x, 900, 0);
  };
  advance(game, 0.5, [player], moveHornetAway);
  const hitsBefore = player.messages('hit').length;
  advance(game, 2, [player], moveHornetAway);
  assert.equal(player.messages('hit').length, hitsBefore);
});

test('an exhausted bee at a dirty cell rests instead of cleaning and returns to work once it is stronger', () => {
  const { game, player, bee } = start({ bees: 2 });
  game.stand(bee, game.world.cell(MIDDLE_CELL));
  soilCellsAround(game, bee);
  force(game, bee, 'clean');
  Object.assign(bee, { energy: 60, hp: 100, heat: 36, nectar: 0, pollen: 0, water: 0 });
  game.acts.resolve(bee);
  assert.equal(bee.hint, Hint.clean);
  bee.energy = 8;
  game.acts.resolve(bee);
  assert.equal(bee.hint, Hint.rest);
  player.input.btn = Button.use;
  const seconds = advance(game, 40, [player], () => bee.hint === Hint.clean);
  assert.ok(bee.energy >= 29 && bee.energy < 46, `stopped resting at energy ${bee.energy.toFixed(0)}`);
  assert.ok(seconds < 34);
});

test('grooming, sharing food and tasting flowers: every bee and every species counts once', () => {
  const { game, player, bee } = start({ bees: 4 });
  const { world, flora } = game;
  const [sister, farSister] = game.entities.filter((other) => other.bot && other.isBee) as [Entity, Entity];
  for (const other of [sister, farSister]) other.bot = new Brain(game, other, 'idle');

  force(game, bee, 'groom');
  game.stand(bee, world.cell(MIDDLE_CELL));
  game.stand(sister, world.cell(MIDDLE_CELL + 2));
  game.stand(farSister, world.cell(MIDDLE_CELL + 400));
  faceTowards(bee, sister);
  sister.hp = 50;
  game.acts.resolve(bee);
  assert.equal(bee.hint, Hint.groom);
  player.input.btn = Button.use;
  advance(game, 3.4, [player], () => {
    faceTowards(bee, sister);
  });
  assert.equal(bee.duty!.n, 1);
  assert.ok(sister.hp > 60);
  assert.notEqual(bee.hint, Hint.groom, 'the same bee does not count twice');

  force(game, bee, 'give');
  bee.nectar = 0.8;
  faceTowards(bee, sister);
  game.acts.resolve(bee);
  assert.equal(bee.hint, Hint.give);
  advance(game, 9, [player], () => {
    faceTowards(bee, sister);
    return bee.duty!.k !== 'give';
  });
  // events are sent every second tick
  advance(game, 0.1, [player]);
  assert.equal(player.lastMessage('done').k, 'give');
  player.input.btn = 0;

  force(game, bee, 'taste');
  const inBloom = world.flowers.filter((flower) => world.open[flower.species] && flora.pollen[flower.id]! > 0.3);
  const [firstSpecies, secondSpecies] = [...new Set(inBloom.map((flower) => flower.species))] as [number, number];
  for (const species of [firstSpecies, firstSpecies, secondSpecies]) {
    bee.pollen = 0;
    bee.nectar = 0;
    bee.hint = Hint.pollen;
    bee.hintTarget = world.flowers.findIndex((flower) => flower.species === species);
    bee.lastFlower = -1;
    bee.body.mode = Mode.walk;
    for (const button of [0, Button.use]) {
      bee.input.btn = button;
      game.acts.run(bee, 0.1);
    }
  }
  assert.deepEqual([bee.duty!.n, bee.duty!.seen!.length], [2, 2]);
});

test('grooming: the chosen bee stays chosen when another one comes a little nearer', () => {
  const { game, bee } = start({ bees: 4 });
  const [first, second] = game.entities.filter((other) => other.bot && other.isBee) as [Entity, Entity];
  game.stand(bee, game.world.cell(MIDDLE_CELL));
  force(game, bee, 'groom');
  const placeAbove = (other: Entity, distance: number) =>
    Object.assign(other.body, bee.body, { y: bee.body.y + distance });
  placeAbove(first, 2);
  placeAbove(second, 3);
  game.acts.resolve(bee);
  assert.deepEqual([bee.hint, bee.hintTarget], [Hint.groom, first.id]);
  placeAbove(second, 1.5);
  game.acts.resolve(bee);
  assert.equal(bee.hintTarget, first.id);
  placeAbove(second, 0.2);
  game.acts.resolve(bee);
  assert.equal(bee.hintTarget, second.id);
});

test('the signal wheel accepts only signals that exist', () => {
  const game = createGame({ bees: 2 });
  const player = new Player(game).join();
  game.emerge(player.entity);
  for (const signal of [1.5, -1, 99, 'x', null, 1]) {
    advance(game, 2, [player]);
    game.message(player.client, { t: 'sig', k: signal });
  }
  advance(game, 0.2, [player]);
  assert.deepEqual(
    player.messages('sig').map((message) => message.k),
    [0, 1],
  );
});

test('resting goes on while another bee walks by', () => {
  const { game, player, bee } = start({ bees: 4 });
  const [sister] = game.entities.filter((other) => other.bot && other.isBee) as [Entity];
  sister.bot = new Brain(game, sister, 'idle');
  game.stand(bee, game.world.cell(MIDDLE_CELL));
  game.stand(sister, game.world.cell(MIDDLE_CELL + 400));
  Object.assign(bee, { energy: 9, hp: 100, heat: 36 });
  player.skilled = false;
  player.input.btn = Button.use;
  advance(game, 1, [player]);
  assert.equal(bee.hint, Hint.rest);
  game.stand(sister, game.world.cell(MIDDLE_CELL + 2));
  faceTowards(bee, sister);
  sister.energy = 90;
  advance(game, 3, [player]);
  assert.equal(bee.hint, Hint.rest);
  assert.ok(bee.energy > 12, `${bee.energy}`);
});

test('an exhausted bee that already holds the key starts to rest when a neighbour walks away', () => {
  const { game, player, bee } = start({ bees: 4 });
  const [sister] = game.entities.filter((other) => other.bot && other.isBee) as [Entity];
  sister.bot = new Brain(game, sister, 'idle');
  game.stand(bee, game.world.cell(MIDDLE_CELL));
  game.stand(sister, game.world.cell(MIDDLE_CELL + 2));
  faceTowards(bee, sister);
  Object.assign(sister, { energy: 90, nectar: 0.6 });
  Object.assign(bee, { energy: 9, hp: 100, heat: 36 });
  player.skilled = false;
  player.input.btn = Button.use;
  advance(game, 0.6, [player]);
  assert.notEqual(bee.hint, Hint.rest);
  assert.ok(bee.hint !== Hint.none);
  bee.energy = 9;
  game.stand(sister, game.world.cell(MIDDLE_CELL + 400));
  advance(game, 4, [player]);
  assert.equal(bee.hint, Hint.rest);
  assert.ok(bee.energy > 12, `${bee.energy}`);
});
