// The hungriest larvae: only their smell leads to them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FULL_LEVEL } from '../../server/colony/cells.ts';
import { possible } from '../../server/duty.ts';
import type { Game } from '../../server/game.ts';
import { Hint, Mode } from '../../shared/actions.ts';
import { Cell, cellSide } from '../../shared/comb.ts';
import { Button } from '../../shared/constants.ts';
import { HUNGRY, SMELLS } from '../../shared/scenes.ts';
import { advance, combCell, MIDDLE_CELL, type Player } from './helpers.ts';
import { begin, partsOf, playUntilDone, scenesOf, startPair, startSolo } from './scene-play.ts';

const standOnCell = (game: Game, { client }: Player, cell: number) => game.message(client, { t: 'dev', cell });

/** Walks over the comb to a cell, and stops with the head above it. Returns how far away it still is. */
function walkTo({ world }: Game, { entity, input }: Player, cell: number): number {
  const [, y, z] = world.cell(cell) as [number, number, number];
  const { body } = entity;
  const [up, along] = [y - body.y, z - body.z];
  const distance = Math.hypot(up, along);
  const isThere = distance < 0.7;
  Object.assign(input, { wx: 0, wy: isThere ? 0 : up / distance, wz: isThere ? 0 : along / distance });
  return distance;
}

/** Every larva has eaten, except for the given ones. */
function setHungry({ colony }: Game, cells: readonly number[]) {
  for (const cell of colony.cellsOf(Cell.larva)) colony.set(cell, Cell.larva, FULL_LEVEL, false);
  for (const cell of cells) colony.set(cell, Cell.larva, 2, false);
}

test('the smell leads from one hungry larva to the next, and each of them has to be found first', () => {
  const solo = startSolo();
  const { game, player, entity } = solo;
  begin(game, player, 'hungry');
  assert.equal(entity.duty!.part, 'brood', 'outside there is nothing to smell');
  standOnCell(game, player, MIDDLE_CELL);
  advance(game, 0.5, [player]);
  const found: number[] = [];
  const passed = playUntilDone(solo, 'hungry', () => {
    const { part, cell } = entity.duty!;
    if (part !== 'seek' || cell === undefined) return;
    if (found.at(-1) !== cell) {
      const [x, y, z] = game.world.cell(cell) as [number, number, number];
      assert.ok(game.colony.hasHungryLarva(cell));
      assert.equal(cellSide(cell), cellSide(MIDDLE_CELL), 'on the side on which the bee walks');
      const distance = Math.hypot(x - entity.body.x, y - entity.body.y, z - entity.body.z);
      assert.ok(distance > SMELLS.hungry.near && distance < 30, `${distance} cm away`);
      found.push(cell);
    }
    const isThere = walkTo(game, player, cell) < 0.7;
    if (entity.hint === Hint.feedLarva) assert.equal(entity.hintTarget, cell, 'no other larva is offered');
    player.input.btn = isThere && entity.hint === Hint.feedLarva && !entity.mustRelease ? Button.use : 0;
  });
  assert.ok(passed < 60, `${passed} s`);
  assert.equal(new Set(found).size, HUNGRY.larvae);
  assert.deepEqual(partsOf(player, 'hungry').slice(0, 2), ['brood', 'seek']);
  advance(game, 0.2, [player]);
  assert.deepEqual(scenesOf(game), []);
});

/** A bee in the middle of the brood with the task, and the larvae around it. */
function startLooking(hungry: readonly number[]) {
  const solo = startSolo();
  const { game, player } = solo;
  setHungry(game, hungry);
  standOnCell(game, player, MIDDLE_CELL);
  begin(game, player, 'hungry');
  advance(game, 0.5, [player]);
  return solo;
}
const NEAR = combCell(2, 40, 36);
const FURTHER = combCell(2, 40, 48);
const ON_THE_BACK = combCell(3, 40, 30);

test('other cells on the way are not offered, and nobody else feeds the larva that is looked for', () => {
  const { game, player, entity } = startLooking([NEAR, FURTHER]);
  assert.equal(entity.duty!.cell, FURTHER, 'the one that is a little further away');
  assert.ok(game.colony.reserved.has(FURTHER));
  for (const type of [Cell.larva, Cell.dirty]) {
    game.colony.set(NEAR, type, 2);
    standOnCell(game, player, NEAR);
    advance(game, 0.3, [player]);
    assert.notEqual(entity.hintTarget, NEAR);
  }
  // whoever is hungry can eat
  game.colony.set(NEAR, Cell.honey, 9);
  entity.energy = 60;
  advance(game, 0.3, [player]);
  assert.deepEqual([entity.hint, entity.hintTarget], [Hint.eat, NEAR]);
  // all larvae can be fed again as soon as the task is another one
  game.colony.set(NEAR, Cell.larva, 2);
  game.message(player.client, { t: 'dev', duty: 'feed' });
  advance(game, 0.3, [player]);
  assert.deepEqual([entity.hint, entity.hintTarget], [Hint.feedLarva, NEAR]);
});

test('when the larva has eaten, or the bee has gone to another comb, the smell comes from another one', () => {
  const { game, player, entity } = startLooking([FURTHER, ON_THE_BACK]);
  assert.equal(entity.duty!.cell, FURTHER);
  standOnCell(game, player, combCell(3, 40, 42));
  advance(game, 0.5, [player]);
  assert.equal(entity.duty!.cell, ON_THE_BACK);
  game.colony.set(ON_THE_BACK, Cell.larva, FULL_LEVEL, false);
  advance(game, 0.5, [player]);
  assert.deepEqual([entity.duty!.part, entity.duty!.cell], ['brood', undefined], 'no other one on this side');
  assert.equal(entity.duty!.n, 0);
});

test('a flight to another place of the comb does not end the search', () => {
  const { game, player, entity } = startLooking([FURTHER]);
  entity.body.mode = Mode.fly;
  entity.body.x += 4;
  advance(game, 0.3, [player]);
  assert.equal(entity.duty!.cell, FURTHER);
});

test('two who share the task look for different larvae', () => {
  const { game, both } = startPair();
  const [ada, bora] = both;
  standOnCell(game, ada, MIDDLE_CELL);
  standOnCell(game, bora, combCell(2, 40, 33));
  begin(game, ada, 'hungry');
  for (let round = 0; round < 6; round++) {
    advance(game, 0.5, both);
    const [one, other] = both.map(({ entity }) => entity.duty!.cell);
    assert.ok(one !== undefined && other !== undefined && one !== other, `${one} and ${other}`);
    for (const cell of [one, other]) game.colony.set(cell, Cell.larva, FULL_LEVEL, false);
  }
});

test('without brood there is no such task', () => {
  const { game, entity } = startSolo();
  assert.ok(possible(game, entity, 'hungry'));
  for (const cell of game.colony.cellsOf(Cell.larva)) game.colony.set(cell, Cell.clean);
  assert.ok(!possible(game, entity, 'hungry'));
});
