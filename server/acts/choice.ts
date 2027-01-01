// Chooses the most sensible work at the place where a bee, a hornet or a robber stands.
import { Hint, Mode } from '../../shared/actions.ts';
import { REST } from '../../shared/rules.ts';
import { nearDew } from '../../shared/wild.ts';
import { FLOWERS, HIVE, POND, Surface } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { offerCombWork, offerHoneyToRob } from './comb-choice.ts';
import { isSwimming, offerPartnerWork, offerRescue, offerSocialWork } from './company.ts';
import { type Choice, RESIN_TRACE, setHint } from './hints.ts';

/** A flower with less than this is empty. */
const MIN_FLOWER_CONTENT = 0.03;
/** The crop is full above this share. */
const FULL_CROP = 0.98;
/** A hornet with more energy does not eat. */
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
  if (mode !== Mode.walk) return;
  if (entity.isHornet) offerHornetWork(game, entity);
  else if (entity.isBee) offerBeeWork(game, entity, previous);
  else if (entity.isRival && entity.body.tag === Surface.comb) offerHoneyToRob(game, entity);
}

// ---- bees ----

function offerBeeWork(game: Game, bee: Entity, previous: Choice) {
  const { tag } = bee.body;
  if (tag === Surface.flower) {
    offerFlower(game, bee);
    if (bee.hint) return;
  }
  if (offerPartnerWork(game, bee, previous) || offerSocialWork(game, bee)) return;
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
  const isThirsty = bee.water + bee.nectar < FULL_CROP || (!bee.bot && bee.energy < REST);
  if (isThirsty && isAtWater(game, bee)) {
    setHint(bee, Hint.water, 0);
    return;
  }
  if (tag === Surface.wood) offerTree(game, bee);
}

function offerFlower({ world, flora }: Game, bee: Entity) {
  const flower = bee.body.ref;
  const species = FLOWERS[world.flowers[flower]!.species]!;
  const hasNectar = species.nectar && flora.nectar[flower]! > MIN_FLOWER_CONTENT;
  const hasPollen = species.pollen && flora.pollen[flower]! > MIN_FLOWER_CONTENT;
  if (hasNectar && bee.nectar + bee.water < 1) setHint(bee, Hint.nectar, flower);
  // resin sticks to the baskets, so there is no room for pollen
  else if (hasPollen && bee.pollen < 1 && bee.resin <= RESIN_TRACE) setHint(bee, Hint.pollen, flower);
}

/** At the entrance of the hive, where resin becomes propolis and where the snow lies. */
function isAtMouth({ world }: Game, { body }: Entity): boolean {
  const { x, y, z } = body;
  const distanceToMouth = Math.hypot(x - HIVE.x, y - world.hiveY - HIVE.mouthY);
  return distanceToMouth < 13 && z > HIVE.z + 26 && z < HIVE.z + 90;
}

/** The shore of the pond or the bird bath. */
export function isAtWater({ world }: Game, { body }: Entity): boolean {
  const pondDistanceSquared = (body.x - POND.x) ** 2 + (body.z - POND.z) ** 2;
  if (pondDistanceSquared < 440 * 440 && body.y < POND.level + 1.7) return true;
  const [x, y, z, radius] = world.birdbath;
  return (body.x - x) ** 2 + (body.z - z) ** 2 < (radius + 5) ** 2 && Math.abs(body.y - y) < 2.4;
}

/** Honeydew for the crop, otherwise resin for the baskets. */
function offerTree(game: Game, bee: Entity) {
  const { world, sky } = game;
  const { x, y, z } = bee.body;
  const { season } = sky.calendar;
  const isDewSeason = season < 2.9 && season > 0.15;
  if (isDewSeason && bee.nectar + bee.water < FULL_CROP && bee.duty?.k !== 'resin') {
    const dew = nearDew(world, x, y, z);
    if (dew >= 0) {
      setHint(bee, Hint.dew, dew);
      return;
    }
  }
  if (bee.resin >= 1 || bee.pollen >= 0.05) return;
  const resin = findResin(game, bee);
  if (resin >= 0) setHint(bee, Hint.resin, resin);
}

/** Index of the drop of resin within reach, or -1. */
const findResin = ({ world }: Game, { body }: Entity) =>
  world.resins.findIndex(
    ({ x, y, z }) => (x - body.x) ** 2 + (y - body.y) ** 2 + (z - body.z) ** 2 < RESIN_REACH_SQUARED,
  );

// ---- hornets ----

function offerHornetWork(game: Game, hornet: Entity) {
  const { tag, ref } = hornet.body;
  if (tag === Surface.comb) {
    offerHoneyToRob(game, hornet);
    return;
  }
  const isHungry = hornet.energy < HORNET_FULL_ENERGY;
  if (tag === Surface.paper || tag === Surface.nest) {
    if (hornet.prey > 0) setHint(hornet, Hint.feedNest, 0);
    else if (isHungry && game.nest.sugar > 2) setHint(hornet, Hint.secretion, 0);
    return;
  }
  if (!isHungry) return;
  if (tag === Surface.flower && game.flora.nectar[ref]! > MIN_FLOWER_CONTENT) setHint(hornet, Hint.drinkSap, ref);
  else if (tag === Surface.wood && findResin(game, hornet) >= 0) setHint(hornet, Hint.drinkSap, TREE_SAP);
}
