// How useful a cell of the comb is for a bee, and what it would do there.
import { Hint } from '../../shared/actions.ts';
import { Cell, STILL_HUNGRY } from '../../shared/comb.ts';
import { isWinter } from '../../shared/seasons.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { DUTY_HINT, MIN_NECTAR, MIN_POLLEN } from './hints.ts';

const FULL_LEVEL = 15;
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
export function evaluateCell(game: Game, entity: Entity, cell: number): Readonly<typeof best> {
  best.hint = 0;
  best.score = 0;
  const type = game.colony.type(cell);
  if (entity.weak) {
    if (type === Cell.honey || type === Cell.nectar) consider(Hint.eat, 100);
    return best;
  }
  const level = game.colony.level(cell);
  // a livelier task may be about one cell only: whatever can wait is not offered in the others
  const isAside = entity.duty?.cell !== undefined && entity.duty.cell !== cell;
  if (!isAside) considerCare(game, entity, cell, type, level);
  considerStoring(game, entity, cell, type, level);
  considerMeal(entity, type);
  if (!isAside) considerStores(game, entity, type, level);
  addBonuses(entity, cell);
  return best;
}

/** Larvae, young queens, dirty and worn cells, and building. */
function considerCare({ colony }: Game, entity: Entity, cell: number, type: number, level: number) {
  if (type === Cell.larva && level <= STILL_HUNGRY && entity.jelly >= 0.1) {
    consider(Hint.feedLarva, 60 + (STILL_HUNGRY - level) * 2);
  }
  if (type === Cell.dirty) {
    if (entity.duty?.k !== 'trash') consider(Hint.clean, 50);
    else if (entity.cargo <= 0) consider(Hint.take, 120);
  }
  if (type === Cell.queen && entity.jelly >= 0.1 && !entity.bot && colony.succession.isHungry(cell))
    consider(Hint.royal, 95);
  if (entity.wax < 0.05) return;
  if (type === Cell.none && colony.frontier(cell)) consider(Hint.build, 40 + level);
  if (type === Cell.worn && !entity.bot) consider(Hint.repair, 52);
}

/** From mouth to mouth: what the bee brings is for the other one, and must not get into a cell while she waits for her. */
const isForMate = ({ duty }: Entity) => duty?.k === 'mouth' && (duty.part === 'await' || duty.part === 'give');
const canStoreNectar = (bee: Entity) => bee.nectar > MIN_NECTAR && !isForMate(bee);

/** Whether the bee can unload its nectar or its pollen in this cell. */
export function hasRoomFor({ colony }: Game, bee: Entity, cell: number, hint: number): boolean {
  const type = colony.type(cell);
  const isClean = type === Cell.clean;
  if (!isClean && colony.level(cell) >= FULL_LEVEL) return false;
  return hint === Hint.storePollen
    ? bee.pollen > MIN_POLLEN && (isClean || type === Cell.pollen)
    : canStoreNectar(bee) && (isClean || type === Cell.nectar || type === Cell.honey);
}

/** Nectar, pollen and water that the bee carries. */
function considerStoring({ colony }: Game, entity: Entity, cell: number, type: number, level: number) {
  const zone = colony.zone[cell]!;
  const hasRoom = level < FULL_LEVEL;
  if (canStoreNectar(entity)) {
    if (type === Cell.nectar && hasRoom) consider(Hint.storeNectar, 75);
    else if (type === Cell.honey && hasRoom) consider(Hint.storeNectar, 76);
    else if (type === Cell.clean) consider(Hint.storeNectar, 45 + Math.min(zone, 1.5) * 18);
  }
  if (entity.pollen > MIN_POLLEN) {
    if (type === Cell.pollen && hasRoom) consider(Hint.storePollen, 78);
    else if (type === Cell.clean) consider(Hint.storePollen, 56 - Math.abs(zone - POLLEN_RING) * 20);
  }
  if (entity.water > 0.08) consider(Hint.cool, colony.temp > HOT_HIVE ? 62 : 36);
}

function considerMeal({ energy }: Entity, type: number) {
  if ((type === Cell.honey || type === Cell.nectar) && energy < 92) consider(Hint.eat, 30 + (energy < 50 ? 50 : 0));
}

/** Pollen for the royal jelly, nectar that ripens, and honey for others: for the hungry ones, or in winter for the bees
 *  that heat. */
function considerStores({ sky }: Game, entity: Entity, type: number, level: number) {
  if (type === Cell.pollen && entity.jelly < 0.85 && entity.pollen <= MIN_POLLEN) {
    consider(Hint.eatPollen, 28 + (entity.jelly < 0.2 ? 20 : 0));
  }
  if (type === Cell.nectar && level >= RIPE_LEVEL) consider(Hint.ripen, 22);
  if (entity.bot) return;
  const isStore = type === Cell.honey || type === Cell.nectar;
  if (isStore && entity.duty?.k === 'give' && entity.nectar < 0.05) consider(Hint.draw, 90);
  const isSealed = type === Cell.honey && level >= FULL_LEVEL;
  if (isSealed && isWinter(sky.calendar.season)) consider(Hint.uncap, 34);
}

function addBonuses(entity: Entity, cell: number) {
  const { hint } = best;
  const duty = entity.duty?.k;
  const needsJelly = (duty === 'queen' || duty === 'feed' || duty === 'royal') && entity.jelly < 0.2;
  if (hint === Hint.eatPollen && needsJelly) best.score += JELLY_BONUS;
  const focus = entity.bot?.focus;
  if (focus && focus.hint === hint && (focus.cell === cell || focus.cell < 0)) best.score += FOCUS_BONUS;
  if (hint && duty !== undefined && DUTY_HINT[duty] === hint) best.score += DUTY_BONUS;
}
