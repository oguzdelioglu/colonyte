// The birth of a player: from a closed cell of the brood, fed by those who cared for it.
import { Act } from '../../shared/actions.ts';
import { Cell, CORE_ROW, cellColumn, cellRow, cellSide } from '../../shared/comb.ts';
import { JOBS } from '../../shared/constants.ts';
import { clamp } from '../../shared/rng.ts';
import { CELLS_PER_SIDE, COMB } from '../../shared/world.ts';
import { flyable } from '../duty/conditions.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { placeAtEntrance, placeInCell, standOnCell, stepOntoComb } from './placement.ts';

/** Who fed a larva, and how often. */
export interface NursingBond {
  nurse: Entity;
  feedings: number;
}

const MAX_BONDS = 600;
/** Cells that are compared to find a good one. */
const CELL_SAMPLES = 160;
/** Score of a cell that is out of the question. */
const UNSUITABLE = -1e9;
/** The combs in the middle of the hive. */
const INNER_SIDES = [2, 3];
/** Around here the young bees of the players hatch. */
const FRONT_CELL = { column: 46, row: 20 } as const;
/** Used when the hive has no cell to be born in. */
const FALLBACK_CELL = 2 * CELLS_PER_SIDE + CORE_ROW * COMB.cols + 30;
/** Where a friend is assumed to be when it does not have a cell. */
const FRIEND_FALLBACK_CELL = 2 * CELLS_PER_SIDE + 2000;
/** Experience for the nurse whose larva became a player. */
const NURSE_XP = 6;

/** Whoever feeds a larva forms a bond with the player who is born from it. */
export function rememberNurse(game: Game, nurse: Entity, cell: number) {
  if (nurse.bot) return;
  const { bonds } = game;
  const previous = bonds.get(cell);
  bonds.set(cell, { nurse, feedings: (previous?.nurse === nurse ? previous.feedings : 0) + 1 });
  if (bonds.size > MAX_BONDS) bonds.delete(bonds.keys().next().value!);
}

/** Wakes up in a closed cell. One who comes through the link of a friend is born next to the friend. */
export function beBorn(game: Game, bee: Entity, friendCode: string) {
  const { colony, bonds } = game;
  const friend = friendCode ? findFriend(game, bee, friendCode) : undefined;
  const cell = chooseBirthCell(game, friend);
  colony.set(cell, Cell.brood, 0);
  const care = colony.care[cell]!;
  placeInCell(game, bee, cell);
  bee.energy = Math.min(90, 74 + care * 3);
  bee.heat = 34;
  bee.jelly = 0.25;
  bee.wax = 0.1;
  for (const job of JOBS) bee.xp[job] += care * 0.6;
  const bond = bonds.get(cell);
  if (bond) thankNurse(game, bee, bond);
  bonds.delete(cell);
  if (friend) introduceFriends(bee, friend);
  sendNurse(game, bee, cell);
}

/**
 * The next life of a player who knows the game: it begins at the entrance, ready to fly, because nobody wants to wait
 * after a death. When the weather is against it, the bee stands on the comb.
 */
export function beBornAgain(game: Game, bee: Entity) {
  const { colony, bonds } = game;
  const cell = chooseBirthCell(game, undefined);
  colony.set(cell, Cell.dirty, 0);
  const bond = bonds.get(cell);
  if (bond) thankNurse(game, bee, bond);
  bonds.delete(cell);
  bee.energy = 90;
  bee.heat = 36;
  bee.jelly = 0.25;
  bee.wax = 0.1;
  bee.age = 0.01;
  if (flyable(game)) placeAtEntrance(game, bee);
  else standOnCell(bee, game.world.cell(cell));
}

const findFriend = (game: Game, bee: Entity, code: string) =>
  game.entities.find((entity) => entity.owner?.profile.meta.inv === code && entity !== bee && entity.isBee);

function chooseBirthCell(game: Game, friend: Entity | undefined): number {
  const { colony } = game;
  const score = friend ? closenessTo(game, friend) : (cell: number) => comfortOf(game, cell);
  const brood = colony.pick(Cell.brood, CELL_SAMPLES, score);
  if (brood >= 0) return brood;
  const clean = colony.pick(Cell.clean, CELL_SAMPLES, score);
  return clean >= 0 ? clean : FALLBACK_CELL;
}

/** Scores cells by how near they are to the friend. */
function closenessTo({ world }: Game, friend: Entity): (cell: number) => number {
  const hasCell = friend.cell >= 0;
  const [, homeY, homeZ] = world.cell(hasCell ? friend.cell : FRIEND_FALLBACK_CELL);
  return (cell) => {
    if (hasCell && cellSide(cell) !== cellSide(friend.cell)) return UNSUITABLE;
    const [, y, z] = world.cell(cell);
    return -Math.hypot(y! - homeY!, z! - homeZ!);
  };
}

/**
 * Prefers larvae that a player has fed, then well cared ones at the lower front of the brood nest: from there the light
 * of the entrance can be seen, and the way into the open is short.
 */
function comfortOf({ colony, bonds, rng }: Game, cell: number): number {
  if (!INNER_SIDES.includes(cellSide(cell))) return UNSUITABLE;
  const wayToFront = Math.hypot(cellColumn(cell) - FRONT_CELL.column, cellRow(cell) - FRONT_CELL.row);
  return (bonds.has(cell) ? 6 : 0) + colony.care[cell]! * 0.2 - wayToFront * 0.2 + rng.next();
}

function thankNurse(game: Game, bee: Entity, { nurse, feedings }: NursingBond) {
  if (nurse.gone || !nurse.client) return;
  nurse.client.event({ t: 'bornfrom', by: bee.owner?.profile.name ?? '', n: feedings });
  game.gain(nurse, 'nurse', NURSE_XP);
  // the new player has no connection yet: join() sets it after the birth
  queueMicrotask(() => bee.client?.event({ t: 'raised', by: nurse.name }));
}

function introduceFriends(bee: Entity, friend: Entity) {
  bee.friend = friend;
  queueMicrotask(() => {
    bee.client?.event({ t: 'friend', id: friend.id, by: friend.name });
    friend.client?.event({ t: 'friend', id: bee.id, by: bee.name });
  });
}

/** Brings a nurse close to the cell, who will give the new bee its first food. */
function sendNurse(game: Game, bee: Entity, cell: number) {
  const nurse = game.entities.find(
    (entity) => entity.bot && entity.isBee && entity.isOnFeet && entity.bot.role === 'nurse' && !entity.bot.newborn,
  );
  if (!nurse?.bot) return;
  const side = cellSide(cell);
  const row = cellRow(cell);
  const column = cellColumn(cell);
  const nearbyRow = clamp(row + (row > 45 ? -9 : 9), 4, 76);
  const nearbyColumn = clamp(column + (column > 30 ? -8 : 8), 4, 55);
  standOnCell(nurse, game.world.cell(side * CELLS_PER_SIDE + nearbyRow * COMB.cols + nearbyColumn));
  nurse.bot.side = side;
  nurse.bot.newborn = bee;
}

/** Leaves the cell, which has to be cleaned afterwards. */
export function emerge(game: Game, bee: Entity) {
  const { colony } = game;
  if (bee.cell >= 0 && colony.type(bee.cell) === Cell.brood) colony.set(bee.cell, Cell.dirty, 0);
  stepOntoComb(game, bee);
  bee.setAct(Act.none);
  bee.busy = 0;
  bee.age = Math.max(bee.age, 0.01);
  game.count(bee, 'emerge', 1);
}
