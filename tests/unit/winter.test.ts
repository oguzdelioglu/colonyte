// The winter: snow in the entrance, numb bees, sealed honey for the cluster, the cleansing flight and the first crocuses.
// Worn cells and young queens are here as well, because the work on them is done in the same way.
import assert from 'node:assert/strict';
import test from 'node:test';
import { winterLoss } from '../../server/colony/climate.ts';
import { force, possible } from '../../server/duty.ts';
import type { Entity } from '../../server/entity.ts';
import { placeAtEntrance } from '../../server/game/placement.ts';
import type { Game } from '../../server/game.ts';
import { Zone } from '../../server/zones.ts';
import { Act, Hint } from '../../shared/actions.ts';
import { Cell, neighbors } from '../../shared/comb.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { HIVE } from '../../shared/world.ts';
import { advance, cellInFront, createGame, type GameSetup, MIDDLE_CELL, Player, placeInAir } from './helpers.ts';

/** The first night of the winter, and the noon of the second day. */
const NIGHT = { season: 3.05, day: 0.06 };
const NOON = { season: 3.9, day: 0.5 };

/** A player on the comb who knows the lessons. */
function start(setup: GameSetup) {
  const game = createGame({ bees: 8, ...setup });
  const player = new Player(game).join();
  const bee = player.entity;
  game.emerge(bee);
  Object.assign(bee, { age: 14, energy: 90, hp: 100, heat: 37, wax: 1, jelly: 1 });
  game.stand(bee, game.world.cell(MIDDLE_CELL));
  // nobody asks about the lesson of leaving the cell
  advance(game, 0.1, [player]);
  player.received.length = 0;
  return { game, player, bee };
}

/** Fills the cell in front of the bee and its neighbours. */
function furnish(game: Game, bee: Entity, type: number, level = 0) {
  const middle = cellInFront(game, bee);
  const cells = [middle, ...neighbors(middle, [])];
  for (const cell of cells) game.colony.set(cell, type, level);
  return cells;
}

/** Holds the use key until the duty is done. */
function work(game: Game, player: Player, seconds: number, keepGoing = () => {}) {
  player.input.btn = Button.use;
  advance(game, seconds, [player], () => {
    keepGoing();
    return !!player.lastMessage('done');
  });
  player.input.btn = 0;
  return player.lastMessage('done');
}

test('a snowy night fills the entrance, which cools the hive, and bees clear it again', () => {
  const { game, player, bee } = start(NIGHT);
  assert.ok(!possible(game, bee, 'snow'));
  game.sky.force = 'snow';
  advance(game, 100, [player]);
  const { drift } = game.winter;
  assert.ok(drift > 0.4, `${drift}`);
  assert.ok(possible(game, bee, 'snow'));
  const env = { season: 3.1, night: 1, rain: 0.6, air: 0 };
  assert.ok(winterLoss({ ...env, snow: drift }, 2000, 9000) > winterLoss(env, 2000, 9000) + 0.5);

  game.sky.force = 'clear';
  force(game, bee, 'snow');
  Object.assign(bee, { energy: 90, heat: 37 });
  placeAtEntrance(game, bee);
  advance(game, 0.2, [player]);
  assert.equal(bee.hint, Hint.snow);
  const done = work(game, player, 20);
  assert.equal(done.k, 'snow');
  assert.ok(done.xp > 0);
  assert.ok(game.winter.drift < drift - 0.3);
});

test('bees that stray from the cluster get numb, and a bee next to them warms them up', () => {
  const { game, player, bee } = start(NIGHT);
  force(game, bee, 'thaw');
  player.skilled = true;
  const isLyingStill = ({ act }: Entity) => act === Act.sleep;
  const warmed: number[] = [];
  advance(game, 25, [player], () => game.winter.numb().some(isLyingStill));
  for (let round = 0; round < 2; round++) {
    game.winter.provideNumb(bee);
    advance(game, 25, [player], () => game.winter.numb().some(isLyingStill));
    const [numb] = game.winter.numb().filter(isLyingStill);
    assert.ok(numb, 'somebody is numb');
    assert.ok(Math.abs(numb.body.x - bee.body.x) < 60);
    Object.assign(bee.body, { ...numb.body, y: numb.body.y + 1.6 });
    Object.assign(bee, { energy: 90, heat: 37 });
    advance(game, 0.2, [player]);
    assert.deepEqual([bee.hint, bee.hintTarget], [Hint.thaw, numb.id]);
    player.input.btn = Button.use;
    advance(game, 10, [player], () => !numb.bot!.isNumb);
    player.input.btn = 0;
    advance(game, 0.3, [player]);
    assert.ok(!numb.bot!.isNumb);
    assert.notEqual(numb.act, Act.sleep);
    assert.ok(!warmed.includes(numb.id), 'not the same one again');
    warmed.push(numb.id);
  }
  assert.equal(player.lastMessage('done').k, 'thaw');
  // at rest again, and nobody gets numb in summer
  assert.ok(!possible(createGame(), bee, 'thaw'));
});

test('a numb bee lies on the side of a comb, where others can stand beside her, and nearly always outside the cluster', () => {
  // whoever has come round stays with the others for a while, so there have to be enough of them
  const { game, player } = start({ ...NIGHT, bees: 36 });
  const { hiveY } = game.world;
  const distances: number[] = [];
  for (let round = 0; round < 5; round++) {
    game.winter.letSomeStray(6);
    const strays = game.winter.numb();
    assert.ok(strays.length >= 5);
    advance(game, 40, [player], () => strays.every(({ act }) => act === Act.sleep));
    for (const { body, bot } of strays) {
      assert.ok(
        Math.abs(body.nx) > 0.9,
        `on the edge: ${(body.y - hiveY).toFixed(1)}, ${(body.z - HIVE.z).toFixed(1)}`,
      );
      distances.push(Math.hypot(body.y - hiveY - 8, body.z - HIVE.z));
      bot!.comeRound();
    }
    advance(game, 8, [player]);
  }
  // now and then another one is in the way
  assert.ok(
    distances.filter((distance) => distance > 10.7).length > distances.length * 0.8,
    `${distances.map(Math.round)}`,
  );
});

test('the way to a numb bee follows her, however slowly she leaves the cluster', () => {
  const { game, player, bee } = start(NIGHT);
  force(game, bee, 'thaw');
  advance(game, 30, [player], () => game.winter.numb().some(({ act }) => act === Act.sleep));
  advance(game, 1.5, [player]);
  const [x, y, z] = player.lastMessage('duty').at;
  const distances = game.winter.numb().map(({ body }) => Math.hypot(body.x - x, body.y - y, body.z - z));
  assert.ok(Math.min(...distances) < 3, `the light is ${Math.min(...distances).toFixed(1)} cm away from her`);
});

test('a numb bee comes round by itself, and when it is attacked', () => {
  const { game, player } = start(NIGHT);
  const [first, second] = game.entities.filter(({ bot }) => bot?.isFree);
  first!.bot!.stray(20);
  second!.bot!.stray(60);
  assert.ok(first!.bot!.isNumb && !first!.bot!.isFree);
  game.combat.hurt(second!, 5, null, 'frog');
  assert.ok(!second!.bot!.isNumb);
  advance(game, 22, [player]);
  assert.ok(!first!.bot!.isNumb);
});

test('a worn cell is of no use until a builder has mended it', () => {
  const { game, player, bee } = start({});
  const cells = furnish(game, bee, Cell.worn);
  assert.ok(possible(game, bee, 'repair'));
  assert.equal(game.colony.store(cells[0]!, Cell.nectar, 5), 0);
  force(game, bee, 'repair');
  const done = work(game, player, 20);
  assert.equal(done.k, 'repair');
  assert.equal(cells.filter((cell) => game.colony.type(cell) === Cell.worn).length, cells.length - 3);
  assert.ok(bee.wax < 1);
});

test('in winter a sealed cell that is opened feeds the bees that heat', () => {
  const { game, player, bee } = start(NIGHT);
  const cells = furnish(game, bee, Cell.honey, 15);
  force(game, bee, 'uncap');
  const { warmth } = game.colony;
  const done = work(game, player, 20);
  assert.equal(done.k, 'uncap');
  assert.equal(cells.filter((cell) => game.colony.level(cell) === 14).length, 3);
  assert.ok(game.colony.warmth > warmth + 0.5);
  const summer = start({});
  furnish(summer.game, summer.bee, Cell.honey, 15);
  assert.ok(!possible(summer.game, summer.bee, 'uncap'));
});

test('cleansing flight: on a mild winter day the bees fly out and come home', () => {
  const { game, player, bee } = start(NOON);
  assert.ok(possible(game, bee, 'airing'));
  force(game, bee, 'airing');
  advance(game, 0.2, [player]);
  const [x, y, z] = bee.duty!.at!;
  assert.ok(Math.hypot(x, z) > 0 && game.world.inHive(x, y, z) < 0.1, 'the place is outside');
  placeInAir(bee, x, y, z);
  advance(game, 0.2, [player]);
  assert.equal(bee.duty!.n, 1);
  assert.equal(player.lastMessage('done'), undefined, 'the way home belongs to it');
  game.stand(bee, game.world.cell(MIDDLE_CELL));
  advance(game, 0.2, [player]);
  assert.equal(player.lastMessage('done').k, 'airing');
  assert.ok(!possible(createGame(), bee, 'airing'), 'not in summer');
});

test('honey from the stores can be passed on, but taking it out and putting it back earns nothing', () => {
  const { game, player, bee } = start(NIGHT);
  const cells = furnish(game, bee, Cell.honey, 12);
  assert.ok(possible(game, bee, 'give'), 'nobody has to look for flowers in winter');
  force(game, bee, 'give');
  // no other bee within reach
  for (const other of game.entities) if (other.bot) placeInAir(other, 0, 20, 300);
  advance(game, 0.2, [player]);
  assert.equal(bee.hint, Hint.draw);
  player.input.btn = Button.use;
  advance(game, 6, [player], () => bee.nectar > 0.1);
  player.input.btn = 0;
  assert.ok(Math.abs(bee.nectar - 9 / (30 * bee.cropFactor)) < 0.01, `${bee.nectar}`);
  assert.ok(bee.drawn > 0);
  const points = bee.xp.forager;
  force(game, bee, 'clean');
  for (const cell of cells) game.colony.set(cell, Cell.honey, 5);
  player.input.btn = Button.use;
  advance(game, 8, [player], () => bee.nectar === 0);
  assert.equal(bee.nectar, 0);
  assert.equal(bee.xp.forager, points);
  assert.equal(bee.stat.nectar ?? 0, 0);
});

test('whoever brings royal jelly to the young queens is thanked when one of them hatches', () => {
  const { game, player, bee } = start({});
  const { succession } = game.colony;
  for (const entity of [...game.entities]) if (entity.kind === Kind.queen) game.remove(entity);
  succession.loseQueen();
  const heirs = game.colony.cellsOf(Cell.queen);
  assert.ok(possible(game, bee, 'royal'));
  game.stand(bee, game.world.cell(heirs[0]!));
  Object.assign(bee.body, { hy: 0.001, hz: 0.001 });
  force(game, bee, 'royal');
  advance(game, 0.2, [player]);
  assert.equal(bee.hint, Hint.royal);
  const before = succession.growth;
  player.input.btn = Button.use;
  advance(game, 6, [player], () => (bee.stat.royal ?? 0) > 0);
  player.input.btn = 0;
  assert.ok(succession.growth > before + 0.1);
  assert.ok(bee.jelly < 1);
  const nursing = bee.xp.nurse;
  succession.growth = 0.999;
  advance(game, 3, [player]);
  assert.equal(player.lastMessage('crowned')?.n, 1);
  assert.ok(bee.xp.nurse >= nursing + 12);
  assert.ok(
    game.entities.some(({ kind }) => kind === Kind.queen),
    'the new queen is there',
  );
});

test('on a mild winter day the first crocuses are open, and the animals still sleep', () => {
  const { game, bee } = start(NOON);
  game.wild.spawn(Kind.mantis, Zone.clover, true);
  advance(game, 3);
  for (const name of ['nectar', 'pollen', 'flowers', 'field', 'visit', 'race', 'guard', 'trash'])
    assert.ok(possible(game, bee, name), name);
  for (const name of ['mantis', 'lizard', 'dragonfly', 'ant', 'dew']) assert.ok(!possible(game, bee, name), name);
  const night = start(NIGHT);
  for (const name of ['nectar', 'flowers', 'water']) assert.ok(!possible(night.game, night.bee, name), name);
});
