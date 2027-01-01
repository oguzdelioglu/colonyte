// What a player sees of gathering: the ring fills while the flower runs out, and a message tells how it ended.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Entity } from '../../server/entity.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { BASKET, Button, CROP, Kind } from '../../shared/constants.ts';
import { FLOWERS, type Flower, Surface } from '../../shared/world.ts';
import { advance, combCell, createGame, makeExperienced, Player, standOnFlower } from './helpers.ts';

/** A grown bee with nothing to carry. */
const FIT = { age: 25, hp: 100, energy: 90, heat: 36, wet: 0, nectar: 0, pollen: 0, water: 0, resin: 0, duty: null };

function start(load: Partial<Entity> = {}) {
  const game = createGame({ bees: 1 });
  const player = new Player(game).join();
  const bee = player.entity;
  game.emerge(bee);
  makeExperienced(bee);
  Object.assign(bee, FIT, load);
  return { game, player, bee };
}

/** A full flower of a species. */
function fullFlower({ world, flora }: ReturnType<typeof createGame>, key: string): Flower {
  const flower = world.flowers.find(({ species }) => FLOWERS[species]!.key === key)!;
  flora.nectar[flower.id] = 1;
  flora.pollen[flower.id] = 1;
  return flower;
}

/** Holds the use key until `isOver`. Returns what the ring has shown in each step, without the last one. */
function gather({ game, player, bee }: ReturnType<typeof start>, isOver: () => boolean): number[] {
  const ring: number[] = [];
  player.input.btn = Button.use;
  const seconds = advance(game, 20, [player], () => {
    if (isOver()) return true;
    ring.push(bee.workProgress);
    return false;
  });
  assert.ok(seconds < 20, 'it has an end');
  return ring;
}

/** Works with a hint that the place does not offer, until the bee has nothing to do any more. */
function workHere({ game, bee }: ReturnType<typeof start>, hint: number, isOver: () => boolean): number[] {
  const ring: number[] = [];
  bee.body.mode = Mode.walk;
  bee.input.btn = Button.use;
  while (!isOver() && ring.length < 600) {
    Object.assign(bee, { hint, hintTarget: 0 });
    game.acts.run(bee, 1 / 30);
    ring.push(bee.workProgress);
  }
  return ring;
}

/** How the work has ended, as the page was told. */
function ends({ game, player }: ReturnType<typeof start>) {
  advance(game, 0.2, [player]);
  return player.messages('load').map(({ k, e, more }) => [k, e, ...(more ? ['more'] : [])]);
}
const isRising = (ring: number[]) => ring.every((value, index) => !index || value >= ring[index - 1]! - 1e-9);
/** The ring goes from nothing to full, without a step back or a jump. */
function assertFills(ring: number[]) {
  const steps = ring.map((value, index) => value - (ring[index - 1] ?? 0));
  assert.ok(isRising(ring), 'the ring never goes back');
  assert.ok(ring[0]! < 0.1 && ring.at(-1)! > 0.95, `${ring[0]} … ${ring.at(-1)}`);
  assert.ok(Math.max(...steps) < 0.12, `largest step ${Math.max(...steps)}`);
}

test('one ring fills for the whole flower: the nectar and then the pollen', () => {
  const scene = start();
  const { game, player, bee } = scene;
  standOnFlower(bee, fullFlower(game, 'daisy'));
  advance(game, 0.2, [player]);
  assert.equal(bee.hint, Hint.nectar);
  assert.equal(bee.workProgress, 0, 'nothing is shown before the key is held');

  const hints = new Set<number>();
  const ring = gather(scene, () => {
    hints.add(bee.hint);
    return !bee.hint;
  });
  assertFills(ring);
  assert.deepEqual([...hints], [Hint.nectar, Hint.pollen, Hint.none], 'one press goes through both');
  assert.deepEqual(ends(scene), [
    ['nectar', 'empty', 'more'],
    ['pollen', 'empty'],
  ]);
  const { nectar, pollen } = FLOWERS.find(({ key }) => key === 'daisy')!;
  assert.ok(bee.nectar * CROP * bee.cropFactor > nectar * 0.9, 'it has got the nectar');
  assert.ok(bee.pollen * BASKET * bee.basketFactor > pollen * 0.9, 'and the pollen');
  player.input.btn = 0;
  advance(game, 0.2, [player]);
  assert.equal(bee.workProgress, 0);
});

test('a flower that has just been emptied is offered again only when it is worth it', () => {
  const scene = start();
  const { game, player, bee } = scene;
  const { id, ...flower } = fullFlower(game, 'daisy');
  const fill = (nectar: number) => {
    game.flora.nectar[id] = nectar;
    game.flora.pollen[id] = 0;
  };
  fill(0.2);
  standOnFlower(bee, { id, ...flower });
  gather(scene, () => !bee.hint);
  assert.deepEqual(ends(scene), [['nectar', 'empty']]);
  player.input.btn = 0;
  advance(game, 0.3, [player]);
  fill(0.2);
  advance(game, 0.2, [player]);
  assert.equal(bee.hint, Hint.none, 'a few drops are not worth a stop');
  fill(0.3);
  advance(game, 0.2, [player]);
  assert.equal(bee.hint, Hint.nectar);
});

test('a full crop and a full basket end it, and the page hears that they are full', () => {
  const scene = start({ nectar: 0.9, pollen: 0.93 });
  const { game, player, bee } = scene;
  const flower = fullFlower(game, 'sunflower');
  standOnFlower(bee, flower);
  advance(game, 0.2, [player]);
  assertFills(gather(scene, () => !bee.hint));
  assert.deepEqual(ends(scene), [
    ['nectar', 'full', 'more'],
    ['pollen', 'full'],
  ]);
  assert.ok(bee.nectar >= 0.999 && bee.pollen >= 0.999);
  assert.ok(game.flora.nectar[flower.id]! > 0.3, 'the flower has more than the bee can carry');
});

test('the ring waits when the key is released and goes on with the next press', () => {
  const scene = start();
  const { game, player, bee } = scene;
  standOnFlower(bee, fullFlower(game, 'sunflower'));
  gather(scene, () => bee.workProgress > 0.4);
  player.input.btn = 0;
  advance(game, 0.2, [player]);
  const reached = bee.workProgress;
  assert.ok(reached > 0.4);
  advance(game, 1, [player]);
  assert.equal(bee.workProgress, reached);
  const ring = gather(scene, () => !bee.hint);
  // the flower has got a little more meanwhile
  assert.ok(ring[0]! > reached - 0.01 && isRising(ring), `${reached} → ${ring[0]}`);
  assert.ok(ring.at(-1)! > 0.97);
});

test('nectar that flows while the bee collects pollen does not take the press away', () => {
  const scene = start();
  const { game, bee } = scene;
  const flower = fullFlower(game, 'daisy');
  game.flora.nectar[flower.id] = 0.1;
  standOnFlower(bee, flower);
  gather(scene, () => bee.hint === Hint.pollen && bee.workProgress > 0.5);
  game.flora.nectar[flower.id] = 0.6;
  assert.ok(isRising(gather(scene, () => bee.hint !== Hint.pollen)));
  assert.deepEqual(ends(scene)[1], ['pollen', 'empty', 'more']);
  assert.equal(bee.hint, Hint.nectar, 'and then the press goes on with the new nectar');
});

test('unloading fills one ring, in however many cells it goes', () => {
  const scene = start({ nectar: 1 });
  const { game, player, bee } = scene;
  game.stand(bee, game.world.cell(combCell(2, 40, 30)));
  for (let row = 34; row <= 46; row++)
    for (let column = 24; column <= 36; column++) game.colony.set(combCell(2, row, column), Cell.clean, 0);
  advance(game, 0.3, [player]);
  assert.equal(bee.hint, Hint.storeNectar);
  const cells = new Set<number>();
  const ring = gather(scene, () => {
    if (bee.hint === Hint.storeNectar) cells.add(bee.hintTarget);
    return !bee.nectar;
  });
  assert.deepEqual(ends(scene), [['nectar', 'stored']]);
  assert.ok(cells.size > 1, 'a full crop needs more than one cell');
  assertFills(ring);
});

test('one press unloads the nectar and then the pollen, with one ring for both', () => {
  const scene = start({ nectar: 0.5, pollen: 0.6 });
  const { game, player, bee } = scene;
  game.stand(bee, game.world.cell(combCell(2, 40, 30)));
  for (let row = 34; row <= 46; row++)
    for (let column = 24; column <= 36; column++) game.colony.set(combCell(2, row, column), Cell.clean, 0);
  advance(game, 0.3, [player]);
  const hints = new Set<number>();
  const ring = gather(scene, () => {
    hints.add(bee.hint);
    return !bee.nectar && !bee.pollen;
  });
  assertFills(ring);
  assert.ok(hints.has(Hint.storeNectar) && hints.has(Hint.storePollen));
  const told = ends(scene);
  assert.equal(told.length, 2, `${told}`);
  assert.deepEqual(told[0]!.slice(1), ['stored', 'more']);
  assert.deepEqual(told[1]!.slice(1), ['stored']);
});

test('a bee that unloads finds room a few cells away, and other work does not stop it', () => {
  const scene = start({ nectar: 0.5, pollen: 0.5, wax: 1, energy: 90 });
  const { game, player, bee } = scene;
  const { colony } = game;
  const middle = combCell(2, 40, 30);
  game.stand(bee, game.world.cell(middle));
  for (let row = 33; row <= 47; row++)
    for (let column = 23; column <= 37; column++) colony.set(combCell(2, row, column), Cell.honey, 15);
  const [near, far, farther, ...others] = [
    [40, 31],
    [40, 33],
    [43, 30],
    [41, 29],
    [39, 29],
  ].map(([row, column]) => combCell(2, row!, column!));
  colony.set(middle, Cell.nectar, 12);
  colony.set(near!, Cell.pollen, 13);
  colony.set(far!, Cell.clean, 0);
  colony.set(farther!, Cell.clean, 0);
  // work that a bee with wax and a broom would rather do
  for (const cell of others) colony.set(cell, Cell.dirty, 0);
  advance(game, 0.3, [player]);
  assert.equal(bee.hint, Hint.storeNectar, 'the best work in front of the bee');
  assertFills(gather(scene, () => !bee.nectar && !bee.pollen));
  assert.deepEqual(
    ends(scene).map(([load]) => load),
    ['nectar', 'pollen'],
  );
  assert.ok(colony.level(far!) + colony.level(farther!) > 0, 'the cells in front of the bee were not enough');
  player.input.btn = 0;
  advance(game, 0.3, [player]);
  assert.equal(bee.hint, Hint.clean, 'then the other work is offered again');
});

test('water and resin end with a full load, too', () => {
  const thirsty = start({ water: 0.7 });
  const { game, player, bee } = thirsty;
  const [x, y, z] = game.world.birdbath;
  Object.assign(bee.body, { mode: Mode.walk, x, y: y + 0.4, z, nx: 0, ny: 1, nz: 0, tag: Surface.stone });
  advance(game, 0.1, [player]);
  assert.equal(bee.hint, Hint.water);
  assertFills(gather(thirsty, () => !bee.hint));
  assert.deepEqual(ends(thirsty), [['water', 'full']]);
  assert.ok(bee.water >= 0.999);

  const sticky = start({ resin: 0.8 });
  assertFills(workHere(sticky, Hint.resin, () => sticky.bee.resin >= 1));
  assert.deepEqual(ends(sticky), [['resin', 'full']]);
});

test('resin and water that the hive has got are told as stored', () => {
  const sticky = start({ resin: 0.3 });
  assertFills(workHere(sticky, Hint.propolis, () => !sticky.bee.resin));
  assert.deepEqual(ends(sticky), [['resin', 'stored']]);

  const wet = start({ water: 0.9 });
  assertFills(workHere(wet, Hint.cool, () => !wet.bee.water));
  assert.deepEqual(ends(wet), [['water', 'stored']]);
});

test('a rest and a meal have an end as well', () => {
  const tired = start({ energy: 38 });
  const { game, player, bee } = tired;
  const [x, z] = [300, 100];
  Object.assign(bee.body, { mode: Mode.walk, x, y: game.world.height(x, z) + 0.4, z, tag: Surface.ground });
  advance(game, 0.3, [player]);
  assert.equal(bee.hint, Hint.rest);
  const ring = gather(tired, () => !bee.hint);
  assertFills(ring);
  assert.deepEqual(ends(tired), [['rest', 'full']]);

  for (const [hint, type, load, state] of [
    [Hint.eat, Cell.honey, 'energy', { energy: 60 }],
    [Hint.eatPollen, Cell.pollen, 'jelly', { jelly: 0.3 }],
  ] as const) {
    const hungry = start(state);
    const cell = combCell(2, 40, 30);
    hungry.game.stand(hungry.bee, hungry.game.world.cell(cell));
    hungry.game.colony.set(cell, type, 15);
    const told = () => hungry.player.messages('load').length > 0;
    hungry.bee.body.mode = Mode.walk;
    hungry.bee.input.btn = Button.use;
    for (let i = 0; i < 600 && !told(); i++) {
      Object.assign(hungry.bee, { hint, hintTarget: cell });
      hungry.game.acts.run(hungry.bee, 1 / 30);
      if (i % 30 === 0) hungry.game.colony.set(cell, type, 15);
      if (hungry.bee.hint !== hint) break;
    }
    assert.deepEqual(ends(hungry), [[load, 'full']]);
  }
});

test('a hornet hears that the flower has run dry, too', () => {
  const game = createGame({ bees: 1 });
  const player = new Player(game).join({ kind: Kind.hornet });
  const hornet = player.entity;
  Object.assign(hornet, { energy: 40, heat: 36, duty: null });
  const flower = fullFlower(game, 'daisy');
  standOnFlower(hornet, flower);
  advance(game, 0.2, [player]);
  assert.equal(hornet.hint, Hint.drinkSap);
  const scene = { game, player, bee: hornet };
  assertFills(gather(scene, () => !hornet.hint));
  assert.deepEqual(ends(scene), [['nectar', 'empty']]);

  const fed = { game, player, bee: hornet };
  Object.assign(hornet, { energy: 90 });
  player.received.length = 0;
  player.input.btn = 0;
  standOnFlower(hornet, fullFlower(game, 'sunflower'));
  advance(game, 0.3, [player]);
  assertFills(gather(fed, () => !hornet.hint));
  assert.deepEqual(ends(fed), [['energy', 'full']]);
});

test('when others empty the flower meanwhile the page hears that it is empty', () => {
  for (const delay of [1, 2, 3]) {
    const scene = start();
    const { game, player, bee } = scene;
    const flower = fullFlower(game, 'daisy');
    standOnFlower(bee, flower);
    gather(scene, () => bee.workProgress > 0.1);
    advance(game, delay / 30, [player]);
    game.flora.nectar[flower.id] = 0;
    game.flora.pollen[flower.id] = 0;
    gather(scene, () => !bee.hint);
    const told = ends(scene);
    assert.ok(told.length >= 1 && told.length <= 2, `${told}`);
    assert.equal(told.at(-1)![1], 'empty');
  }
});
