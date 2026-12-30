// Finds the most useful cell in front of a bee on the comb.
import { Hint } from '../../shared/actions.ts';
import { Cell, neighbors } from '../../shared/comb.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { evaluateCell } from './cell-value.ts';
import { setHint } from './hints.ts';

/** Distance from the middle of the body to the head, in cm. */
const HEAD_DISTANCE = 0.55;
/** Additional score of the cell right below the head. */
const BELOW_HEAD_BONUS = 6;
/** A hornet robs cells with at least this level of honey. */
const MIN_LOOT_LEVEL = 3;

const neighbourCells: number[] = [];

/** The cell below the head, or -1. */
const cellBelowHead = ({ world }: Game, { body }: Entity) =>
  world.nearestCell(body.ref, body.nx, body.y + body.hy * HEAD_DISTANCE, body.z + body.hz * HEAD_DISTANCE);

/** Whether the cell is the one below the head or next to it. */
export function isCellInReach(game: Game, entity: Entity, cell: number): boolean {
  const middle = cellBelowHead(game, entity);
  return middle >= 0 && (cell === middle || neighbors(middle, neighbourCells).includes(cell));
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
