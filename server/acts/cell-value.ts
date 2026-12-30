// How useful a cell of the comb is for a bee, and what it would do there.
import { Hint } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';
import { DUTY_HINT } from './hints.ts';

const FULL_LEVEL = 15;
/** Larvae above this level have had enough. */
const FED_LARVA_LEVEL = 11;
/** Nectar can be ripened from this level on. */
const RIPE_LEVEL = 8;
/** The zone of the comb where pollen belongs: a ring around the brood. */
const POLLEN_RING = 0.85;
/** From this temperature on the hive needs water, °C. */
const HOT_HIVE = 35.4;
/** Additional score for the work of the current duty, and for what a bot has decided to do. */
const DUTY_BONUS = 35;
const FOCUS_BONUS = 100;
/** Additional score of pollen for a nurse who has run out of jelly. */
const JELLY_BONUS = 60;

/** The best work found so far. One object serves every evaluation, which saves an allocation per cell. */
const best = { hint: 0, score: 0 };

function consider(hint: number, score: number) {
  if (score <= best.score) return;
  best.hint = hint;
  best.score = score;
}

/** The best work in a cell; `hint` is 0 when there is none. The next call reuses the result. */
export function evaluateCell(game: Game, ent: Ent, cell: number): Readonly<typeof best> {
  best.hint = 0;
  best.score = 0;
  const type = game.colony.type(cell);
  if (ent.weak) {
    if (type === Cell.honey || type === Cell.nectar) consider(Hint.eat, 100);
    return best;
  }
  const level = game.colony.level(cell);
  considerCare(game, ent, cell, type, level);
  considerStoring(game, ent, cell, type, level);
  considerFood(ent, type, level);
  addBonuses(ent, cell);
  return best;
}

/** Larvae, dirty cells and building. */
function considerCare({ colony }: Game, ent: Ent, cell: number, type: number, level: number) {
  if (type === Cell.larva && level <= FED_LARVA_LEVEL && ent.jelly >= 0.1) {
    consider(Hint.feedLarva, 60 + (FED_LARVA_LEVEL - level) * 2);
  }
  if (type === Cell.dirty) {
    if (ent.duty?.k !== 'trash') consider(Hint.clean, 50);
    else if (ent.cargo <= 0) consider(Hint.take, 120);
  }
  if (type === Cell.none && ent.wax >= 0.05 && colony.frontier(cell)) consider(Hint.build, 40 + level);
}

/** Nectar, pollen and water that the bee carries. */
function considerStoring({ colony }: Game, ent: Ent, cell: number, type: number, level: number) {
  const zone = colony.zone[cell]!;
  const hasRoom = level < FULL_LEVEL;
  if (ent.nectar > 0.034) {
    if (type === Cell.nectar && hasRoom) consider(Hint.storeNectar, 75);
    else if (type === Cell.honey && hasRoom) consider(Hint.storeNectar, 76);
    else if (type === Cell.clean) consider(Hint.storeNectar, 45 + Math.min(zone, 1.5) * 18);
  }
  if (ent.pollen > 0.05) {
    if (type === Cell.pollen && hasRoom) consider(Hint.storePollen, 78);
    else if (type === Cell.clean) consider(Hint.storePollen, 56 - Math.abs(zone - POLLEN_RING) * 20);
  }
  if (ent.water > 0.08) consider(Hint.cool, colony.temp > HOT_HIVE ? 62 : 36);
}

function considerFood(ent: Ent, type: number, level: number) {
  if ((type === Cell.honey || type === Cell.nectar) && ent.energy < 92) {
    consider(Hint.eat, 30 + (ent.energy < 50 ? 50 : 0));
  }
  if (type === Cell.pollen && ent.jelly < 0.85 && ent.pollen <= 0.05) {
    consider(Hint.eatPollen, 28 + (ent.jelly < 0.2 ? 20 : 0));
  }
  if (type === Cell.nectar && level >= RIPE_LEVEL) consider(Hint.ripen, 22);
}

function addBonuses(ent: Ent, cell: number) {
  const { hint } = best;
  const duty = ent.duty?.k;
  const needsJelly = (duty === 'queen' || duty === 'feed') && ent.jelly < 0.2;
  if (hint === Hint.eatPollen && needsJelly) best.score += JELLY_BONUS;
  const focus = ent.bot?.focus;
  if (focus && focus.hint === hint && (focus.cell === cell || focus.cell < 0)) best.score += FOCUS_BONUS;
  if (hint && duty !== undefined && DUTY_HINT[duty] === hint) best.score += DUTY_BONUS;
}
