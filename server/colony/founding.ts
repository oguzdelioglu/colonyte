// The comb of a new colony: the middle comb half built, a small brood nest, a ring of pollen, some honey above it.
import { BROOD, CELLS, Cell, cellRow, cellSide } from '../../shared/comb.ts';
import type { Rng } from '../../shared/rng.ts';
import { type CombCells, FULL_LEVEL } from './cells.ts';

/** Edges of the zones around the brood nest (see nestZone). */
const BROOD_EDGE = 0.62;
const POLLEN_EDGE = 0.92;
const HONEY_EDGE = 1.02;

interface Contents {
  type: number;
  level: number;
  /** How long the brood has been in the cell (s). */
  age: number;
}

const contents = (type: number, level = 0, age = 0): Contents => ({ type, level, age });

/** Fills the empty comb. */
export function furnishComb(comb: CombCells, rng: Rng, withoutBrood: boolean) {
  for (let cell = 0; cell < CELLS; cell++) {
    const lowestRow = lowestBuiltRow(cellSide(cell)) + waviness(cell) + rng.range(-1, 1);
    comb.dirtySet.add(cell);
    if (cellRow(cell) < lowestRow) continue;
    const { type, level, age } = chooseContents(comb.zone[cell]!, rng, withoutBrood);
    comb.set(cell, type, level);
    comb.since[cell] = comb.time - age;
  }
}

/** The comb hangs from the top: the middle one reaches down furthest. */
function lowestBuiltRow(side: number): number {
  if (side === 2 || side === 3) return 24;
  return side === 1 || side === 4 ? 55 : 64;
}

const waviness = (cell: number) => Math.sin((cell % 60) * 0.21 + cellSide(cell)) * 3;

function chooseContents(zone: number, rng: Rng, withoutBrood: boolean): Contents {
  const chance = rng.next();
  // This draw is not used. It stays because the same seed has to give the same colony.
  rng.next();
  if (zone < BROOD_EDGE) {
    if (chance < 0.82) return chooseBrood(rng, withoutBrood);
    return contents(rng.chance(0.3) ? Cell.dirty : Cell.clean);
  }
  if (zone < POLLEN_EDGE && chance < 0.42) return contents(Cell.pollen, 4 + rng.int(11));
  if (zone > HONEY_EDGE && chance < 0.5)
    return rng.chance(0.72) ? contents(Cell.honey, FULL_LEVEL) : contents(Cell.nectar, 3 + rng.int(11));
  return contents(chance > 0.97 ? Cell.dirty : Cell.clean);
}

/** Brood of every age between a fresh egg and a bee about to hatch. */
function chooseBrood(rng: Rng, withoutBrood: boolean): Contents {
  const age = rng.next() * (BROOD.egg + BROOD.larva + BROOD.pupa);
  let brood = contents(Cell.brood, 0, age - BROOD.egg - BROOD.larva);
  if (age < BROOD.egg) brood = contents(Cell.egg, 0, age);
  else if (age < BROOD.egg + BROOD.larva) brood = contents(Cell.larva, 9 + rng.int(6), age - BROOD.egg);
  return withoutBrood ? contents(Cell.clean, brood.level) : brood;
}
