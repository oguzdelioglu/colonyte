// Finds the most useful cell in front of a bee on the comb.
import { Hint } from '../../shared/actions.ts';
import { Cell, neighbors } from '../../shared/comb.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { evaluateCell, hasRoomFor } from './cell-value.ts';
import { isUnloading, setHint } from './hints.ts';

/** Distance from the middle of the body to the head, in cm. */
const HEAD_DISTANCE = 0.55;
/** Additional score of the cell right below the head. */
const BELOW_HEAD_BONUS = 6;
/** A hornet robs cells with at least this level of honey. */
const MIN_LOOT_LEVEL = 3;
/** A player who unloads goes on in cells up to so many steps from the head, so that one press is enough for everything. */
const UNLOADING_STEPS = 4;

const neighbourCells: number[] = [];
const cellsAround: number[] = [];

/** The cell below the head, or -1. */
const cellBelowHead = ({ world }: Game, { body }: Entity) =>
  world.nearestCell(body.ref, body.nx, body.y + body.hy * HEAD_DISTANCE, body.z + body.hz * HEAD_DISTANCE);

/** A cell and all others up to `steps` cells from it, the nearest first. The next call reuses the result. */
function around(middle: number, steps: number): readonly number[] {
  cellsAround.length = 0;
  cellsAround.push(middle);
  let first = 0;
  for (let step = 0; step < steps; step++) {
    const last = cellsAround.length;
    for (; first < last; first++) {
      for (const cell of neighbors(cellsAround[first]!, neighbourCells))
        if (!cellsAround.includes(cell)) cellsAround.push(cell);
    }
  }
  return cellsAround;
}

/** Whether the bee can work on the cell from where it stands: the one below the head, or next to it. */
export function isCellInReach(game: Game, entity: Entity, cell: number): boolean {
  const middle = cellBelowHead(game, entity);
  return middle >= 0 && around(middle, isUnloading(entity.hint) ? UNLOADING_STEPS : 1).includes(cell);
}

/** Goes on with unloading, in the nearest cell with room: first for the same load, then for the other one. */
export function offerRoom(game: Game, entity: Entity, load: number): boolean {
  const middle = cellBelowHead(game, entity);
  if (middle < 0) return false;
  const other = load === Hint.storeNectar ? Hint.storePollen : Hint.storeNectar;
  for (const hint of [load, other]) {
    const cell = around(middle, UNLOADING_STEPS).find((one) => hasRoomFor(game, entity, one, hint));
    if (cell === undefined) continue;
    setHint(entity, hint, cell);
    return true;
  }
  return false;
}

/** Chooses among the cell below the head and its neighbours. */
export function offerCombWork(game: Game, entity: Entity) {
  const middle = cellBelowHead(game, entity);
  if (middle < 0) return;
  const first = evaluateCell(game, entity, middle);
  let bestHint = first.hint;
  let bestScore = first.hint ? first.score + BELOW_HEAD_BONUS : 0;
  let bestCell = first.hint ? middle : -1;
  for (const cell of neighbors(middle, neighbourCells)) {
    const { hint, score } = evaluateCell(game, entity, cell);
    if (!hint || score <= bestScore) continue;
    bestHint = hint;
    bestScore = score;
    bestCell = cell;
  }
  if (bestCell >= 0) setHint(entity, bestHint, bestCell);
}

export function offerHoneyToRob(game: Game, hornet: Entity) {
  const middle = cellBelowHead(game, hornet);
  if (middle < 0) return;
  const { colony } = game;
  const isWorthRobbing = (cell: number) => colony.type(cell) === Cell.honey && colony.level(cell) >= MIN_LOOT_LEVEL;
  const cell = [middle, ...neighbors(middle, neighbourCells)].find(isWorthRobbing);
  if (cell !== undefined) setHint(hornet, Hint.loot, cell);
}
