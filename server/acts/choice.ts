// Chooses the most sensible work at the place where a bee, a hornet or a robber stands.
import { Hint, Mode } from '../../shared/actions.ts';
import { REST } from '../../shared/rules.ts';
import { nearDew } from '../../shared/wild.ts';
import { FLOWERS, HIVE, POND, Surface } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { offerCatch, offerThread } from './catching.ts';
import { offerCombWork, offerHoneyToRob, offerRoom } from './comb-choice.ts';
import { isSwimming, offerPartnerWork, offerRescue, offerSocialWork, offerWarmth } from './company.ts';
import {
  type Choice,
  EMPTY_FLOWER,
  FED_ENERGY,
  FULL_LOAD,
  isUnloading,
  REFILLED_FLOWER,
  RESIN_TRACE,
  setHint,
} from './hints.ts';

/** A bee with more in its crop does not begin to drink. One that has begun goes on until it is full. */
const ALMOST_FULL = 0.98;
/** A hornet with more energy does not begin to eat. */
const HORNET_FULL_ENERGY = 96;
/** Squared reach of a drop of resin, in cm. */
const RESIN_REACH_SQUARED = 36;
/** Target of a hornet that drinks at a tree instead of a flower. */
const TREE_SAP = 65535;

export function offerWork(game: Game, entity: Entity) {
  const { mode } = entity.body;
  if (mode === Mode.cell) {
    setHint(entity, Hint.emerge, entity.cell);
    return;
  }
  const previous: Choice = { hint: entity.hint, target: entity.hintTarget };
  setHint(entity, Hint.none, 0);
  if (entity.isBee && (mode === Mode.walk || isSwimming(entity)) && offerRescue(game, entity)) return;
  if (mode === Mode.fly && offerThread(entity)) return;
  if (mode !== Mode.walk || offerWarmth(game, entity, previous)) return;
  if (entity.isHornet) offerHornetWork(game, entity, previous);
  else if (entity.isBee) offerBeeWork(game, entity, previous);
  else if (entity.isRival && entity.body.tag === Surface.comb) offerHoneyToRob(game, entity);
}

// ---- bees ----

const isFanning = ({ duty }: Entity) => duty?.k === 'duet' || duty?.k === 'breeze';

function offerBeeWork(game: Game, bee: Entity, previous: Choice) {
  if (isFanning(bee) && isAtMouth(game, bee)) {
    // nothing else may come between the beats, and two bees fan in turn
    if (bee.duty?.part === 'beat') setHint(bee, Hint.fan, 0);
    return;
  }
  const { tag } = bee.body;
  if (tag === Surface.flower) {
    offerFlower(game, bee, previous);
    if (bee.hint) return;
  }
  const hasBegunToUnload = !bee.bot && bee.busy > 0 && isUnloading(previous.hint);
  if (hasBegunToUnload && tag === Surface.comb && offerRoom(game, bee, previous.hint)) return;
  if (offerCatch(game, bee, previous) || offerPartnerWork(game, bee, previous) || offerSocialWork(game, bee)) return;
  if (tag === Surface.comb) {
    offerCombWork(game, bee);
    return;
  }
  if (bee.resin > RESIN_TRACE && isAtMouth(game, bee)) {
    setHint(bee, Hint.propolis, 0);
    return;
  }
  if (!bee.bot && game.winter.isSnowedIn && isAtMouth(game, bee)) {
    setHint(bee, Hint.snow, 0);
    return;
  }
  const isThirsty = hasRoomFor(Hint.water, bee, previous) || (!bee.bot && bee.energy < REST);
  if (isThirsty && isAtWater(game, bee)) {
    setHint(bee, Hint.water, 0);
    return;
  }
  if (tag === Surface.wood) offerTree(game, bee, previous);
}

/** Whether the crop has room for what this work would put into it. */
function hasRoomFor(hint: number, bee: Entity, previous: Choice): boolean {
  const hasBegun = bee.busy > 0 && previous.hint === hint;
  return bee.nectar + bee.water < (hasBegun ? FULL_LOAD : ALMOST_FULL);
}

/**
 * Whether the flower below has something to get. A player who has begun with it is told how that ends, also when others have
 * emptied it meanwhile. After the player itself has emptied it, a few drops are not enough to begin again.
 */
function hasFood({ flora }: Game, { body, drained }: Entity, food: 'nectar' | 'pollen', hasBegun: boolean): boolean {
  const content = flora[food][body.ref]!;
  if (drained[food] === body.ref) return content > REFILLED_FLOWER;
  return hasBegun || content > EMPTY_FLOWER;
}

/** Whether a player is in the middle of this work, and at the same flower. */
const isInMiddleOf = (hint: number, { bot, busy, body }: Entity, previous: Choice) =>
  !bot && busy > 0 && previous.hint === hint && previous.target === body.ref;

function offerFlower(game: Game, bee: Entity, previous: Choice) {
  const flower = bee.body.ref;
  const species = FLOWERS[game.world.flowers[flower]!.species]!;
  const hasBegun = (food: 'nectar' | 'pollen') => isInMiddleOf(Hint[food], bee, previous);
  const has = (food: 'nectar' | 'pollen') => species[food] > 0 && hasFood(game, bee, food, hasBegun(food));
  const canDrink = has('nectar') && bee.nectar + bee.water < FULL_LOAD;
  // resin sticks to the baskets, so there is no room for pollen
  const canCollect = has('pollen') && bee.pollen < FULL_LOAD && bee.resin <= RESIN_TRACE;
  if (canDrink && !(canCollect && hasBegun('pollen'))) setHint(bee, Hint.nectar, flower);
  else if (canCollect) setHint(bee, Hint.pollen, flower);
}

/** At the entrance of the hive, where resin becomes propolis and where the snow lies. */
export function isAtMouth({ world }: Game, { body }: Entity): boolean {
  const { x, y, z } = body;
  const distanceToMouth = Math.hypot(x - HIVE.x, y - world.hiveY - HIVE.mouthY);
  return distanceToMouth < 13 && z > HIVE.z + 26 && z < HIVE.z + 90;
}

/** The same on its feet: it can work there. */
export const standsAtMouth = (game: Game, entity: Entity) => entity.body.mode === Mode.walk && isAtMouth(game, entity);

/** The shore of the pond or the bird bath. */
export function isAtWater({ world }: Game, { body }: Entity): boolean {
  const pondDistanceSquared = (body.x - POND.x) ** 2 + (body.z - POND.z) ** 2;
  if (pondDistanceSquared < 440 * 440 && body.y < POND.level + 1.7) return true;
  const [x, y, z, radius] = world.birdbath;
  return (body.x - x) ** 2 + (body.z - z) ** 2 < (radius + 5) ** 2 && Math.abs(body.y - y) < 2.4;
}

/** Honeydew for the crop, otherwise resin for the baskets. */
function offerTree(game: Game, bee: Entity, previous: Choice) {
  const { world, sky } = game;
  const { x, y, z } = bee.body;
  const { season } = sky.calendar;
  const isDewSeason = season < 2.9 && season > 0.15;
  if (isDewSeason && hasRoomFor(Hint.dew, bee, previous) && bee.duty?.k !== 'resin') {
    const dew = nearDew(world, x, y, z);
    if (dew >= 0) {
      setHint(bee, Hint.dew, dew);
      return;
    }
  }
  if (bee.resin >= FULL_LOAD || bee.pollen >= 0.05) return;
  const resin = findResin(game, bee);
  if (resin >= 0) setHint(bee, Hint.resin, resin);
}

/** Index of the drop of resin within reach, or -1. */
const findResin = ({ world }: Game, { body }: Entity) =>
  world.resins.findIndex(
    ({ x, y, z }) => (x - body.x) ** 2 + (y - body.y) ** 2 + (z - body.z) ** 2 < RESIN_REACH_SQUARED,
  );

// ---- hornets ----

function offerHornetWork(game: Game, hornet: Entity, previous: Choice) {
  const { tag, ref } = hornet.body;
  if (tag === Surface.comb) {
    offerHoneyToRob(game, hornet);
    return;
  }
  const isEating = hornet.busy > 0 && (previous.hint === Hint.drinkSap || previous.hint === Hint.secretion);
  const isHungry = hornet.energy < (isEating ? FED_ENERGY : HORNET_FULL_ENERGY);
  if (tag === Surface.paper || tag === Surface.nest) {
    if (hornet.prey > 0) setHint(hornet, Hint.feedNest, 0);
    else if (isHungry && game.nest.sugar > 2) setHint(hornet, Hint.secretion, 0);
    return;
  }
  if (!isHungry) return;
  if (tag === Surface.flower) {
    const hasBegun = isInMiddleOf(Hint.drinkSap, hornet, previous);
    if (hasFood(game, hornet, 'nectar', hasBegun)) setHint(hornet, Hint.drinkSap, ref);
  } else if (tag === Surface.wood && findResin(game, hornet) >= 0) setHint(hornet, Hint.drinkSap, TREE_SAP);
}
