import { Act, Hint } from '../../shared/actions.ts';
import { SHIFT } from '../../shared/scenes.ts';
import type { Entity } from '../entity.ts';

/** Work that was offered, and the cell, flower or being it is about. */
export interface Choice {
  hint: number;
  target: number;
}

/** Levels of a cell that a full crop and a full pollen basket fill. */
export const CROP_LV = 30;
export const BASKET_LV = 20;

/** The animation of each kind of work. */
export const HINT_ACT: Record<number, number> = {
  [Hint.nectar]: Act.drink,
  [Hint.pollen]: Act.pollen,
  [Hint.water]: Act.drink,
  [Hint.resin]: Act.build,
  [Hint.eat]: Act.drink,
  [Hint.storeNectar]: Act.nurse,
  [Hint.storePollen]: Act.pack,
  [Hint.clean]: Act.clean,
  [Hint.feedLarva]: Act.nurse,
  [Hint.build]: Act.build,
  [Hint.ripen]: Act.fan,
  [Hint.give]: Act.feed,
  [Hint.ask]: Act.feed,
  [Hint.rescue]: Act.feed,
  [Hint.propolis]: Act.build,
  [Hint.feedQueen]: Act.feed,
  [Hint.feedNest]: Act.nurse,
  [Hint.secretion]: Act.feed,
  [Hint.cool]: Act.nurse,
  [Hint.eatPollen]: Act.drink,
  [Hint.emerge]: Act.emerge,
  [Hint.drinkSap]: Act.drink,
  [Hint.groom]: Act.clean,
  [Hint.rest]: Act.drink,
  [Hint.dew]: Act.drink,
  [Hint.take]: Act.clean,
  [Hint.loot]: Act.drink,
  [Hint.repair]: Act.build,
  [Hint.royal]: Act.nurse,
  [Hint.uncap]: Act.build,
  [Hint.snow]: Act.clean,
  [Hint.thaw]: Act.shiver,
  [Hint.draw]: Act.drink,
  [Hint.warm]: Act.shiver,
  [Hint.fan]: Act.fan,
  [Hint.unload]: Act.feed,
  [Hint.sniff]: Act.sniff,
  [Hint.grab]: Act.sniff,
  [Hint.cut]: Act.bite,
};

/** The work of the current duty is preferred, so that the player sees it when a place offers several things to do. */
export const DUTY_HINT: Record<string, number> = {
  ask: Hint.ask,
  clean: Hint.clean,
  feed: Hint.feedLarva,
  hungry: Hint.feedLarva,
  queen: Hint.feedQueen,
  build: Hint.build,
  honey: Hint.ripen,
  nectar: Hint.storeNectar,
  pollen: Hint.storePollen,
  water: Hint.cool,
  give: Hint.give,
  groom: Hint.groom,
  repair: Hint.repair,
  royal: Hint.royal,
  uncap: Hint.uncap,
};

/** Smaller remains in the crop and in the baskets are dropped. Both are less than one level of a cell. */
export const MIN_NECTAR = 0.02;
export const MIN_POLLEN = 0.03;
/** Whether the crop has room for the nectar of a forager. */
export const hasRoomForLoad = ({ nectar, water, cropFactor }: Entity) =>
  nectar + water + SHIFT.load / cropFactor <= FULL_LOAD;
/** Less resin than this is not worth a way home, and leaves room for pollen. */
export const RESIN_TRACE = 0.01;

/** A flower with less than this is empty, and one that a bee has just emptied needs so much to be worth it again. */
export const EMPTY_FLOWER = 0.03;
export const REFILLED_FLOWER = 0.25;
/** A crop or a basket with more than this is full. */
export const FULL_LOAD = 0.999;
/** A bee or a hornet with this much energy has eaten enough. */
export const FED_ENERGY = 97;

/** The bee gives away what it carries. It goes on in the next cell when one is full. */
export const isUnloading = (hint: number) => hint === Hint.storeNectar || hint === Hint.storePollen;
export const isFlowerWork = (hint: number) => hint === Hint.nectar || hint === Hint.pollen;

/** Offers a kind of work on a target: a cell, a flower, a place or another bee. */
export function setHint(entity: Entity, hint: number, target: number) {
  entity.hint = hint;
  // the target travels as 16 bits
  entity.hintTarget = target & 65535;
}
