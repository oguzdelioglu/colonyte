// State of the comb cells, one byte each (low 4 bits: content, high 4 bits: level), and the layout of the brood nest.
import { CELLS, CELLS_PER_SIDE, COMB } from './world.ts';

/**
 * Content of a cell. The level means:
 * none (not built yet): progress of the building; larva: how well fed it is;
 * pollen, nectar and honey: how full the cell is, where honey at 15 is capped;
 * queen (a young queen grows up in it): how far she is.
 * worn: an old cell whose walls have to be repaired before anything goes in again.
 */
export const Cell = {
  none: 0,
  clean: 1,
  dirty: 2,
  egg: 3,
  larva: 4,
  brood: 5,
  pollen: 6,
  nectar: 7,
  honey: 8,
  worn: 9,
  queen: 10,
} as const;
export type Cell = (typeof Cell)[keyof typeof Cell];

/** Up to this level a larva takes food. */
export const STILL_HUNGRY = 11;

export const cellType = (cell: number) => cell & 15;
export const cellLevel = (cell: number) => cell >> 4;
export const packCell = (type: number, level = 0) => (type & 15) | (Math.max(0, Math.min(15, level)) << 4);

export const cellSide = (id: number) => Math.floor(id / CELLS_PER_SIDE);
export const cellRow = (id: number) => Math.floor((id % CELLS_PER_SIDE) / COMB.cols);
export const cellColumn = (id: number) => id % COMB.cols;

/** Row in the middle of the brood nest. */
export const CORE_ROW = 47;
const CORE_COLUMN = 29.5;
/** Half width and half heights of the brood nest, in cells. */
const NEST_COLUMNS = 24;
const NEST_ROWS_UP = 17;
const NEST_ROWS_DOWN = 24;
/** The brood nest is smaller on the outer sides: added to the zone, by side. */
const SIDE_OFFSET = [0.55, 0.2, 0, 0, 0.2, 0.55] as const;

/** Layout of the nest: 0 is the middle of the brood, about 1 the ring of pollen, more is the belt of honey. */
export function nestZone(id: number): number {
  const row = cellRow(id);
  const column = cellColumn(id);
  const sideOffset = SIDE_OFFSET[cellSide(id)] ?? 0;
  const dy = (row - CORE_ROW) / (row > CORE_ROW ? NEST_ROWS_UP : NEST_ROWS_DOWN);
  return Math.sqrt(((column - CORE_COLUMN) / NEST_COLUMNS) ** 2 + dy * dy) + sideOffset;
}

/** The up to six neighbours of a cell on the same side. */
export function neighbors(id: number, out: number[] = []): number[] {
  out.length = 0;
  const row = cellRow(id);
  const column = cellColumn(id);
  const firstOfSide = cellSide(id) * CELLS_PER_SIDE;
  const addCell = (r: number, c: number) => {
    if (r >= 0 && r < COMB.rows && c >= 0 && c < COMB.cols) out.push(firstOfSide + r * COMB.cols + c);
  };
  // Odd rows are shifted by half a cell.
  const shift = row & 1 ? 1 : 0;
  addCell(row, column - 1);
  addCell(row, column + 1);
  addCell(row + 1, column - 1 + shift);
  addCell(row + 1, column + shift);
  addCell(row - 1, column - 1 + shift);
  addCell(row - 1, column + shift);
  return out;
}

/** Length of the stages of the brood, in seconds. */
export const BROOD = { egg: 360, larva: 720, pupa: 1440 } as const;
export { CELLS };
