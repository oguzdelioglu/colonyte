// Lessons and tasks: no player is ever stuck with work that cannot be done. Protection and rescue of new players.

import assert from 'node:assert/strict';
import test from 'node:test';
import { Brain } from '../../server/bots.ts';
import { give } from '../../server/duty/assign.ts';
import { HORNET_TASKS } from '../../server/duty/catalog.ts';
import { force, nextDuty, possible } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Button, DAY_S, Kind } from '../../shared/constants.ts';
import { HIVE } from '../../shared/world.ts';
import { advance, createGame, faceTowards, MIDDLE_CELL, Player } from './helpers.ts';

/** Step of a task that is not a lesson. */
const NO_LESSON = 99;
/** The lesson in which the bee asks for food. */
const ASK_LESSON = 5;
/** First lesson of a hornet. */
const HORNET_LESSONS_FROM = 20;

test('a lesson never blocks: a player who is not hungry can ask for food too, and eating honey counts as well', () => {
  const game = createGame({ bees: 2 });
  const bee = new Player(game).join().entity;
  const nurse = game.entities.find((other) => other.bot && other.isBee)!;
  nurse.bot = new Brain(game, nurse, 'idle');
  game.emerge(bee);
  assert.equal(bee.duty!.k, 'exit', 'the first way leads into the open');
  give(game, bee, [ASK_LESSON, ASK_LESSON + 1]);
  game.stand(bee, game.world.cell(MIDDLE_CELL));
  game.stand(nurse, game.world.cell(MIDDLE_CELL + 2));
  faceTowards(bee, nurse);
  bee.energy = 85;
  game.acts.resolve(bee);
  assert.equal(bee.hint, Hint.ask, 'asking is possible at energy 85');
  game.count(bee, 'eat', 1);
  assert.equal(bee.duty!.step, ASK_LESSON + 1);
  bee.energy = 85;
  game.acts.resolve(bee);
  assert.notEqual(bee.hint, Hint.ask, 'after the lesson a full bee does not ask for food');
});

test('a lesson does not wait: whoever does later work moves on to it and never goes back', () => {
  const game = createGame({ bees: 2 });
  const bee = new Player(game).join().entity;
  const progress = () => [bee.duty!.k, bee.duty!.step, bee.duty!.n];
  game.emerge(bee);
  assert.deepEqual(progress(), ['exit', 1, 0]);
  game.count(bee, 'gather', 1);
  assert.deepEqual(progress(), ['sip', 3, 1]);
  game.count(bee, 'exit', 1);
  assert.deepEqual(progress(), ['sip', 3, 1]);
  bee.energy = 60;
  game.count(bee, 'pollen', 6);
  assert.deepEqual(progress(), ['ask', 5, 0]);
  game.count(bee, 'feed', 1);
  assert.deepEqual(progress(), ['feed', 7, 1]);
  game.count(bee, 'clean', 1);
  assert.deepEqual(progress(), ['feed', 7, 1]);
  game.count(bee, 'feed', 1);
  assert.equal(bee.duty!.step, NO_LESSON);
  assert.equal(bee.owner!.profile.meta.taught, 1);
});

test('in every season, hour and age the given task can be done right then', () => {
  const NURSERY_CELLS: number[] = [Cell.larva, Cell.egg, Cell.brood, Cell.dirty];
  const LATE_AUTUMN = 2.9;
  const given = new Set<string>();
  for (const season of [0.1, 0.6, 1.5, 2.5, 2.85, 3.05, 3.5, 3.9])
    for (const day of [0.02, 0.3, 0.5, 0.75, 0.9]) {
      const game = createGame({ bees: 1, season, day, seed: 3 });
      const { colony } = game;
      const bee = new Player(game).join().entity;
      game.step();
      game.emerge(bee);
      given.add(bee.duty!.k);
      // in winter there is no brood and nothing to clean
      if (season > LATE_AUTUMN)
        for (let cell = 0; cell < colony.cells.length; cell++)
          if (NURSERY_CELLS.includes(colony.type(cell))) colony.set(cell, Cell.clean, 0);
      for (const age of [0.5, 5, 14, 19, 30])
        for (let round = 0; round < 12; round++) {
          bee.age = age;
          nextDuty(game, bee);
          const duty = bee.duty!.k;
          given.add(duty);
          assert.ok(possible(game, bee, duty), `season ${season} time ${day} age ${age}: ${duty}`);
        }
    }
  for (const duty of ['ask', 'clean', 'feed', 'queen', 'build', 'honey', 'guard', 'nectar', 'pollen', 'warm', 'exit'])
    assert.ok(given.has(duty), `${duty} was never given`);
});

test('at night a flower task turns into work inside, the lesson goes on in the morning', () => {
  const game = createGame({ bees: 2, season: 1.3, day: 0.95 });
  const player = new Player(game).join();
  const bee = player.entity;
  game.emerge(bee);
  bee.duty = { k: 'sip', goal: 2, n: 0, job: 'forager', step: 3 };
  const seconds = advance(game, 30, [player], () => bee.duty!.k !== 'sip');
  assert.ok(seconds > 9 && seconds < 16, `${seconds.toFixed(0)} s`);
  assert.ok(bee.duty!.left!.includes(3));
  assert.ok(bee.duty!.step > 4, 'work in the hive meanwhile');

  game.offset += DAY_S * 0.4;
  advance(game, 1, [player]);
  nextDuty(game, bee);
  assert.deepEqual([bee.duty!.k, bee.duty!.step], ['sip', 3]);

  bee.duty = { k: 'nectar', goal: 40, n: 12, job: 'forager', step: NO_LESSON };
  game.offset += DAY_S * 0.6;
  bee.nectar = 0.5;
  advance(game, 20, [player]);
  assert.equal(bee.duty!.k, 'nectar', 'a bee with a load is not interrupted');
});

test('lessons of a hornet: take wing, hunt, feed the nest, drink the secretion', () => {
  const game = createGame({ bees: 16, seed: 7 });
  const player = new Player(game).join({ kind: Kind.hornet });
  const hornet = player.entity;
  assert.deepEqual([hornet.duty!.k, hornet.duty!.step], ['exit', HORNET_LESSONS_FROM]);
  player.playAs('hornet');
  const seconds = advance(game, 560, [player], () => {
    const isFeedingNest = hornet.duty!.step === HORNET_LESSONS_FROM + 2;
    // the last lesson needs an appetite
    if (isFeedingNest) hornet.energy = Math.min(hornet.energy, 45);
    return hornet.duty!.step === NO_LESSON;
  });
  advance(game, 0.2, [player]);
  assert.ok(hornet.alive);
  assert.deepEqual(
    player.messages('done').map((message) => message.k),
    ['exit', 'prey', 'nestfood', 'sap'],
    `${seconds.toFixed(0)} s`,
  );
  assert.equal(hornet.duty!.step, NO_LESSON);
  assert.equal(hornet.owner!.profile.meta.taught, 2);
  const tasks = ['nestfood', ...HORNET_TASKS.map(([name]) => name)];
  assert.ok(tasks.includes(hornet.duty!.k), hornet.duty!.k);
});

test('a hungry hornet that never left the nest gets the flying lesson and energy when it returns', () => {
  const game = createGame({ bees: 7 });
  const player = new Player(game).join({ kind: Kind.hornet });
  Object.assign(player.entity, { duty: { k: 'prey', goal: 1, n: 0, job: '', step: NO_LESSON }, energy: 0, age: 5 });
  advance(game, 0.5, [player]);
  player.leave();
  const hornet = new Player(game).join({ kind: Kind.hornet, token: player.token }).entity;
  assert.ok(hornet.age >= 5);
  assert.deepEqual([hornet.duty!.k, hornet.duty!.step], ['exit', HORNET_LESSONS_FROM]);
  assert.ok(hornet.energy >= 30);
});

for (const isRookie of [true, false])
  test(`a bot hornet ${isRookie ? 'leaves a new player alone' : 'hunts an experienced player'}`, () => {
    const game = createGame({ bees: 0 });
    const player = new Player(game).join();
    const bee = player.entity;
    for (const other of [...game.entities]) if (other.bot && other.isBee) game.remove(other);
    game.emerge(bee);
    if (!isRookie) bee.owner!.profile.meta.lives = 1;
    const hornet = game.spawnBot(Kind.hornet);
    Object.assign(hornet.body, {
      x: HIVE.x + 30,
      y: game.world.hiveY + 10,
      z: HIVE.z + 160,
      mode: Mode.fly,
      air: 1,
    });
    hornet.bot!.state = 'hunt';
    hornet.bot!.timer = 80;
    let wasHunted = false;
    advance(game, 70, [player], () => {
      hornet.energy = 90;
      Object.assign(bee, { energy: 90, heat: 37, age: 1 });
      if (bee.hp > 0 && bee.body.mode !== Mode.held)
        Object.assign(bee.body, { x: HIVE.x, y: game.world.hiveY - 10, z: HIVE.z + 150, mode: Mode.fly });
      wasHunted ||= player.messages('hunt').length > 0;
      return wasHunted;
    });
    assert.equal(wasHunted, !isRookie);
    if (isRookie) assert.equal(player.messages('hurt').length, 0);
  });

test('a hurt player who calls for help is reached by a bot bee nearby', () => {
  const game = createGame({ bees: 10, seed: 5 });
  const player = new Player(game).join({ name: 'Hurt' });
  const bee = player.entity;
  game.emerge(bee);
  Object.assign(bee.body, { x: 160, z: -330, y: game.world.height(160, -330) + 12, mode: Mode.fly, air: 1 });
  advance(game, 0.2, [player]);
  game.combat.hurt(bee, 500, null, 'frog');
  advance(game, 6, [player]);
  assert.ok(bee.hp <= 0);
  assert.ok(!game.entities.some((other) => other.bot?.patient === bee), 'nobody comes without a call');
  game.message(player.client, { t: 'help' });
  const seconds = advance(game, 52, [player], () => bee.hp > 0);
  assert.ok(bee.hp > 0, 'nobody saved the bee');
  assert.equal(player.lastMessage('coming').n, 2);
  advance(game, 0.2, [player]);
  assert.ok(player.lastMessage('saved'));
  assert.ok(seconds > 3, `${seconds.toFixed(0)} s`);
  console.log(`   saved after ${seconds.toFixed(0)} s`);
});

/** A nurse with royal jelly on the comb of the queen. */
function startNurse() {
  const game = createGame({ bees: 10 });
  const player = new Player(game).join();
  advance(game, 0.2, [player]);
  const bee = player.entity;
  const queen = game.entities.find((other) => other.kind === Kind.queen)!;
  game.emerge(bee);
  bee.age = 6;
  bee.jelly = 0.6;
  return { game, player, bee, queen };
}
/** Puts the bee on the comb below the queen. headingY: 1 looks up to her, -1 looks away. */
function standBelowQueen(bee: Entity, queen: Entity, below: number, aside: number, headingY: number) {
  const { x, y, z, nx, tag, ref } = queen.body;
  Object.assign(bee.body, {
    mode: Mode.walk,
    x,
    y: y - below,
    z: z + aside,
    nx,
    ny: 0,
    nz: 0,
    hx: 0,
    hy: headingY,
    hz: 0,
    tag,
    ref,
  });
}

test('feeding the queen: the use key always goes to her, even facing away between cells, and she waits', () => {
  const { game, player, bee, queen } = startNurse();
  advance(game, 1, [player]);
  standBelowQueen(bee, queen, 3.4, 0, -1);
  force(game, bee, 'queen');
  queen.energy = 97;
  const hints = new Set<number>();
  const queenStart = { x: queen.body.x, y: queen.body.y, z: queen.body.z };
  advance(game, 0.3, [player]);
  player.input.btn = Button.use;
  const seconds = advance(game, 10, [player], () => {
    const isFeeding = bee.duty?.k === 'queen';
    if (isFeeding) hints.add(bee.hint);
    return !isFeeding;
  });
  assert.deepEqual([...hints], [Hint.feedQueen], 'other work got in the way');
  assert.ok(seconds > 3 && seconds < 7, `took ${seconds} s`);
  assert.ok(queen.distanceSquaredTo(queenStart) < 9, 'the queen did not wait');
});

test('a walking queen waits for the nurse next to her, so the bee catches up', () => {
  const { game, player, bee, queen } = startNurse();
  force(game, bee, 'queen');
  standBelowQueen(bee, queen, 7, 1, 1);
  advance(game, 0.2, [player]);
  const seconds = advance(game, 6, [player], () => {
    const x = queen.body.x - bee.body.x;
    const y = queen.body.y - bee.body.y;
    const z = queen.body.z - bee.body.z;
    const distance = Math.hypot(x, y, z) || 1;
    Object.assign(player.input, { wx: x / distance, wy: y / distance, wz: z / distance });
    assert.ok(bee.hint === 0 || bee.hint === Hint.feedQueen, `cell work was offered: ${bee.hint}`);
    return bee.hint === Hint.feedQueen;
  });
  assert.ok(seconds < 3, `did not catch up: ${seconds}`);
});
