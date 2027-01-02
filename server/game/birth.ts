// The birth of a player: from a closed cell of the brood, fed by those who cared for it.
import { Act } from '../../shared/actions.ts';
import { Cell, CORE_ROW, cellColumn, cellRow, cellSide } from '../../shared/comb.ts';
import { JOBS } from '../../shared/constants.ts';
import { clamp } from '../../shared/rng.ts';
import { CELLS_PER_SIDE, COMB } from '../../shared/world.ts';
import { flightObstacle } from '../duty/conditions.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { placeAtEntrance, placeInCell, standOnCell, stepOntoComb } from './placement.ts';

/** Who fed a larva, and how often. */
export interface Nursing {
  nurse: Entity;
  feedings: number;
}

const MAX_NURSINGS = 600;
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
/** The same for everyone who has raised the new queen. */
const HEIR_NURSE_XP = 12;

/** Whoever feeds a larva is thanked by the player who is born from it. */
export function rememberNurse(game: Game, nurse: Entity, cell: number) {
  if (nurse.bot) return;
  const { nursings } = game;
  const previous = nursings.get(cell);
  nursings.set(cell, { nurse, feedings: (previous?.nurse === nurse ? previous.feedings : 0) + 1 });
  if (nursings.size > MAX_NURSINGS) nursings.delete(nursings.keys().next().value!);
}

/** Wakes up in a closed cell. One who comes to play with a friend is born next to this friend. */
export function beBorn(game: Game, bee: Entity, friend: Entity | null) {
  const { colony } = game;
  const cell = chooseBirthCell(game, friend);
  colony.set(cell, Cell.brood, 0);
  const care = colony.care[cell]!;
  placeInCell(game, bee, cell);
  bee.energy = Math.min(90, 74 + care * 3);
  bee.heat = 34;
  bee.jelly = 0.25;
  bee.wax = 0.1;
  for (const job of JOBS) {
    bee.xp[job] += care * 0.6;
    bee.inherited[job] = bee.xp[job];
  }
  thankNurse(game, bee, cell);
  sendNurse(game, bee, cell);
}

/**
 * The next life of a player who knows the game: it begins at the entrance, ready to fly, because nobody wants to wait
 * after a death. When the weather is against it, the bee stands on the comb.
 */
export function beBornAgain(game: Game, bee: Entity) {
  const { colony } = game;
  const cell = chooseBirthCell(game, null);
  colony.set(cell, Cell.dirty, 0);
  thankNurse(game, bee, cell);
  bee.energy = 90;
  bee.heat = 36;
  bee.jelly = 0.25;
  bee.wax = 0.1;
  bee.age = 0.01;
  if (!flightObstacle(game)) placeAtEntrance(game, bee);
  else standOnCell(bee, game.world.cell(cell));
}

function chooseBirthCell(game: Game, friend: Entity | null): number {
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
function comfortOf({ colony, nursings, rng }: Game, cell: number): number {
  if (!INNER_SIDES.includes(cellSide(cell))) return UNSUITABLE;
  const wayToFront = Math.hypot(cellColumn(cell) - FRONT_CELL.column, cellRow(cell) - FRONT_CELL.row);
  return (nursings.has(cell) ? 6 : 0) + colony.care[cell]! * 0.2 - wayToFront * 0.2 + rng.next();
}

/** Somebody has fed the larva in this cell: both hear of it. */
function thankNurse(game: Game, bee: Entity, cell: number) {
  const nursing = game.nursings.get(cell);
  game.nursings.delete(cell);
  if (!nursing) return;
  const { nurse, feedings } = nursing;
  if (nurse.gone || !nurse.client) return;
  nurse.client.event({ t: 'bornfrom', by: bee.owner?.profile.name ?? '', n: feedings });
  game.gain(nurse, 'nurse', NURSE_XP);
  // the new player has no connection yet: join() sets it after the birth
  queueMicrotask(() => bee.client?.event({ t: 'raised', by: nurse.name }));
}

/** Remembers who brings royal jelly to the young queens. */
export function rememberHeirNurse(game: Game, { owner }: Entity) {
  if (owner) game.heirNursings.set(owner.id, (game.heirNursings.get(owner.id) ?? 0) + 1);
}

/** A new queen has hatched: everyone who has fed her hears of it. */
export function thankHeirNurses(game: Game) {
  for (const [id, feedings] of game.heirNursings) {
    const nurse = game.owned.get(id);
    if (!nurse?.client) continue;
    nurse.client.event({ t: 'crowned', n: feedings });
    game.gain(nurse, 'nurse', HEIR_NURSE_XP);
  }
  game.heirNursings.clear();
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
