// The cells of the comb with their bookkeeping: contents, ages, and for every type a list of its cells, so that random
// cells of a type can be picked quickly. The stores (honey, nectar, pollen) are counted in cell levels.
import { CELLS, Cell, cellRow, neighbors, nestZone, packCell } from '../../shared/comb.ts';
import type { Rng } from '../../shared/rng.ts';

/** Level of a completely filled cell. */
export const FULL_LEVEL = 15;
/** Score of a cell that must not be picked. */
export const UNSUITABLE = -1e9;

const CELL_TYPES = 16;
const TOP_ROW = 79;
/** Pollen belongs into this ring around the brood nest (see nestZone). */
export const POLLEN_ZONE = 0.85;

export class CombCells {
  /** One byte per cell: type in the lower four bits, level in the upper ones. */
  cells = new Uint8Array(CELLS);
  /** Colony time at which the cell got its current contents. */
  since = new Float64Array(CELLS);
  /** How often the larva in the cell has been fed by hand. */
  care = new Uint8Array(CELLS);
  /** Distance from the brood nest (see nestZone). */
  zone = new Float32Array(CELLS);
  /** Number of cells and sum of their levels, by type. */
  count = new Int32Array(CELL_TYPES);
  levelSum = new Float64Array(CELL_TYPES);
  /** Colony time (s). */
  time = 0;
  /** Cells whose change has not been sent yet. */
  dirtySet = new Set<number>();
  /** Cells at which a player works or stands ready to, with the bee of the player. Nobody else changes them then. */
  reserved = new Map<number, unknown>();
  protected rng: Rng;
  /** The cells of each type, in any order, and the place of each cell in its list. */
  private lists: Int32Array[] = [];
  private listIndex = new Int32Array(CELLS);
  private neighborCells: number[] = [];

  constructor(rng: Rng) {
    this.rng = rng;
    for (let type = 0; type < CELL_TYPES; type++) this.lists.push(new Int32Array(CELLS));
    for (let i = 0; i < CELLS; i++) this.zone[i] = nestZone(i);
  }

  // ---- access ----
  type(i: number) {
    return this.cells[i]! & 15;
  }

  level(i: number) {
    return this.cells[i]! >> 4;
  }

  /** `fresh`: the contents are new, their age starts at 0. */
  set(i: number, t: number, l = 0, fresh = true) {
    const before = this.cells[i]!;
    const typeBefore = before & 15;
    const after = packCell(t, l);
    if (before === after && !fresh) return;
    this.levelSum[typeBefore]! -= before >> 4;
    this.levelSum[t]! += after >> 4;
    if (typeBefore !== t) {
      this.removeFromList(i, typeBefore);
      this.addToList(i, t);
      if (t !== Cell.larva && t !== Cell.brood && t !== Cell.egg) this.care[i] = 0;
    }
    if (fresh) this.since[i] = this.time;
    if (before !== after) {
      this.cells[i] = after;
      this.dirtySet.add(i);
    }
  }

  private addToList(cell: number, type: number) {
    const end = this.count[type]!;
    this.listIndex[cell] = end;
    this.lists[type]![end] = cell;
    this.count[type] = end + 1;
  }

  /** The last cell of the list takes the free place. */
  private removeFromList(cell: number, type: number) {
    const list = this.lists[type]!;
    const index = this.listIndex[cell]!;
    const end = this.count[type]! - 1;
    const last = list[end]!;
    this.count[type] = end;
    list[index] = last;
    this.listIndex[last] = index;
  }

  /** The cell with the best score among `tries` random cells of the type that no player uses; -1 = none. */
  pick(t: number, tries: number, score: (i: number) => number): number {
    const count = this.count[t]!;
    const list = this.lists[t]!;
    let best = -1;
    let bestScore = UNSUITABLE;
    if (!count) return -1;
    for (let k = 0; k < tries; k++) {
      const cell = list[(this.rng.next() * count) | 0]!;
      const cellScore = this.reserved.has(cell) ? UNSUITABLE : score(cell);
      if (cellScore > bestScore) {
        bestScore = cellScore;
        best = cell;
      }
    }
    return bestScore <= -1e8 ? -1 : best;
  }

  /** All cells of a type, for types with few cells. */
  cellsOf(type: number): number[] {
    return [...this.lists[type]!.subarray(0, this.count[type])];
  }

  /** Whether a cell can be built here: an empty place next to a finished cell or at the top. */
  frontier(i: number) {
    if (this.type(i) !== Cell.none) return false;
    for (const neighbor of neighbors(i, this.neighborCells)) if (this.type(neighbor) !== Cell.none) return true;
    return cellRow(i) === TOP_ROW;
  }

  // ---- all cells at once ----
  /** Takes the whole comb away. */
  protected clear() {
    this.cells.fill(0);
    this.count.fill(0);
    this.levelSum.fill(0);
    for (let i = 0; i < CELLS; i++) {
      this.listIndex[i] = i;
      this.lists[Cell.none]![i] = i;
    }
    this.count[Cell.none] = CELLS;
    this.care.fill(0);
  }

  /** Ages of the contents in tenths of a second, as they are saved. */
  protected agesInTenths(): Uint16Array {
    return Uint16Array.from(this.since, (since) => Math.min(65535, Math.max(0, Math.round((this.time - since) * 10))));
  }

  protected restore(cells: Uint8Array, agesInTenths: Uint16Array, time: number) {
    this.time = time;
    this.count.fill(0);
    this.levelSum.fill(0);
    for (let i = 0; i < CELLS; i++) {
      const cell = cells[i]!;
      this.cells[i] = cell;
      this.levelSum[cell & 15]! += cell >> 4;
      this.addToList(i, cell & 15);
      this.since[i] = time - (agesInTenths[i] ?? 0) / 10;
      this.dirtySet.add(i);
    }
  }

  // ---- stores ----
  get honey() {
    return this.levelSum[Cell.honey]!;
  }

  get nectar() {
    return this.levelSum[Cell.nectar]!;
  }

  get pollen() {
    return this.levelSum[Cell.pollen]!;
  }

  get brood() {
    return this.count[Cell.egg]! + this.count[Cell.larva]! + this.count[Cell.brood]!;
  }

  get built() {
    return CELLS - this.count[Cell.none]!;
  }

  /** Stores goods in cells of their type or in clean ones; returns the amount that found a place. */
  put(t: number, units: number): number {
    let left = units;
    for (let k = 0; k < 12 && left >= 1; k++) {
      const cell = this.findStorage(t);
      if (cell < 0) break;
      const stored = Math.min(Math.floor(left), FULL_LEVEL - this.level(cell));
      if (stored <= 0) continue;
      this.set(cell, t, this.level(cell) + stored, true);
      left -= stored;
    }
    return units - left;
  }

  /** The fullest cell with space left, otherwise a clean one: pollen near the brood, honey further out. */
  private findStorage(type: number): number {
    const started = this.pick(type, 10, (i) => (this.level(i) >= FULL_LEVEL ? UNSUITABLE : this.level(i)));
    if (started >= 0) return started;
    const clean = this.pick(Cell.clean, 14, (i) =>
      type === Cell.pollen ? -Math.abs(this.zone[i]! - POLLEN_ZONE) : Math.min(this.zone[i]!, 1.6),
    );
    if (clean >= 0) this.set(clean, type, 0);
    return clean;
  }

  /** Takes goods out of the emptiest cells first; returns the amount. */
  take(t: number, units: number): number {
    let taken = 0;
    for (let k = 0; k < 40 && taken < units; k++) {
      const cell = this.pick(t, 6, (i) => -this.level(i));
      if (cell < 0) break;
      const level = this.level(cell);
      const portion = Math.min(level, Math.ceil(units - taken));
      taken += portion;
      if (level - portion <= 0) this.set(cell, Cell.clean, 0);
      else this.set(cell, t, level - portion, false);
    }
    return taken;
  }

  /** Eats some nectar and mostly honey, only nectar when the honey is used up. Returns the amount. */
  eat(units: number) {
    let eaten = this.take(Cell.nectar, units * 0.35);
    eaten += this.take(Cell.honey, units - eaten);
    if (eaten < units) eaten += this.take(Cell.nectar, units - eaten);
    return eaten;
  }
}
