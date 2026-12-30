// Work on the cells of the comb: find a suitable cell, walk there, hold the use key.
import { cellSide } from '../../shared/comb.ts';
import { Button } from '../../shared/constants.ts';
import { CELLS_PER_SIDE, Surface } from '../../shared/world.ts';
import { UNSUITABLE } from '../colony/cells.ts';
import type { Brain } from './brain.ts';

type CellScore = (cell: number) => number;

const cellPosition: number[] = [];
const allEqual: CellScore = () => 0;

/** Whether a player works on the cell or stands ready to. Bots leave it alone then. */
function isUsedByPlayer({ game, entity }: Brain, cell: number): boolean {
  for (const { entity: player } of game.clients) {
    if (!player?.hint || player === entity) continue;
    if (player.body.tag === Surface.comb && player.hintTarget === cell) return true;
  }
  return false;
}

/** A good cell of this type on the bot's own side of the comb, the near ones first; -1 = none. */
export function findCell(brain: Brain, cellType: number, score: CellScore = allEqual, tries = 60): number {
  const { colony, world } = brain.game;
  const { body } = brain.entity;
  const firstCell = brain.side * CELLS_PER_SIDE;
  return colony.pick(cellType, tries, (cell) => {
    if (cell < firstCell || cell >= firstCell + CELLS_PER_SIDE || isUsedByPlayer(brain, cell)) return UNSUITABLE;
    world.cell(cell, cellPosition);
    return score(cell) - Math.hypot(cellPosition[1]! - body.y, cellPosition[2]! - body.z) * 0.35;
  });
}

/** Keeps doing the work named by `hint` on cells of this type. False if there is none left. */
export function workOnCells(brain: Brain, hint: number, cellType: number, score?: CellScore): boolean {
  const { colony } = brain.game;
  const { entity: bee } = brain;
  if (!brain.focus || brain.focus.hint !== hint) {
    brain.focus = { hint, cell: -1 };
    brain.target = -1;
  }
  const hasTarget =
    brain.target >= 0 &&
    colony.type(brain.target) === cellType &&
    cellSide(brain.target) === brain.side &&
    !isUsedByPlayer(brain, brain.target);
  if (!hasTarget) {
    brain.target = findCell(brain, cellType, score);
    brain.arrivalTries = 0;
    if (brain.target < 0) return false;
    brain.focus.cell = brain.target;
  }
  const distance = brain.walkToCell(brain.target);
  if (bee.hint === hint && distance < 1.5) {
    brain.stop();
    bee.input.btn = Button.use;
  } else if (distance < 0.5) {
    brain.arrivalTries++;
    if (brain.arrivalTries > 6) {
      brain.target = -1;
      brain.arrivalTries = 0;
    }
  }
  return true;
}
