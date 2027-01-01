// Work of the hornets, and of robber bees: robbing honey, drinking, and feeding the larvae in the nest.
import { WORK } from '../../shared/rules.ts';
import { FLOWERS } from '../../shared/world.ts';
import { note } from '../game/notebook.ts';
import { EMPTY_FLOWER, FED_ENERGY } from './hints.ts';
import type { WorkStep } from './work-step.ts';

const JUICE_PER_LEVEL = 1.5;
/** Energy that a hornet gets out of one unit of nectar, sap or secretion. */
const ENERGY = { sap: 9, secretion: 2 } as const;
/** Honey levels taken from a cell at once. */
const LOOT_LEVELS = 6;
/** Honey levels that fill the crop of a robber bee. */
const ROBBER_LOAD = 18;

/** Takes honey from the comb, which alarms the hive. */
export function lootHoney(step: WorkStep) {
  const { game, entity, target } = step;
  const factor = step.advanceUnit(WORK.loot, 'guard');
  if (!factor) return;
  const levels = game.colony.draw(target, LOOT_LEVELS);
  if (levels > 0 && entity.isRival) {
    entity.nectar = Math.min(1, entity.nectar + levels / ROBBER_LOAD);
    game.events.stolen(levels);
    game.combat.alarm(entity.body.x, entity.body.y, entity.body.z, null);
  } else if (levels > 0) {
    entity.energy = Math.min(100, entity.energy + levels * 3);
    game.nest.addJuice(levels * JUICE_PER_LEVEL);
    game.gain(entity, 'guard', 4 * factor);
    game.count(entity, 'loot', 1);
    game.combat.alarm(entity.body.x, entity.body.y, entity.body.z, null);
  }
  step.reselect();
}

/** Brings prey to the larvae. */
export function feedNest(step: WorkStep) {
  if (!step.advanceUnit(WORK.nest, 'nurse')) return;
  step.game.nest.feed(step.entity);
  step.reselect();
}

/** Drinks the sweet secretion that the larvae give in return for prey. */
export function drinkSecretion(step: WorkStep) {
  const { game, entity, dt } = step;
  const amount = Math.min(game.nest.sugar, dt * 9);
  game.nest.addJuice(-amount);
  const gained = amount * ENERGY.secretion;
  entity.energy = Math.min(100, entity.energy + gained);
  entity.hp = Math.min(100, entity.hp + dt * 5);
  game.count(entity, 'sap', gained);
  step.showRest(Math.max(0, FED_ENERGY - entity.energy), gained);
  const isFed = entity.energy >= FED_ENERGY;
  if (isFed || game.nest.sugar < 1) step.reselect();
  if (isFed) step.endLoad('energy', 'full');
}

/** Drinks from a flower, or from a tree, which never runs dry. */
export function drinkSap(step: WorkStep) {
  const { game, entity, target, dt } = step;
  const flower = game.world.flowers[target];
  entity.drained.nectar = -1;
  const amount = flower ? game.flora.sip(target, dt * 0.5) : dt * 0.28;
  if (flower && amount > 0) note(entity, 'flower', flower.species);
  const gained = amount * ENERGY.sap;
  entity.energy = Math.min(100, entity.energy + gained);
  game.count(entity, 'sap', gained);
  const untilFed = Math.max(0, FED_ENERGY - entity.energy);
  const content = flower ? Math.max(0, game.flora.nectar[target]! - EMPTY_FLOWER) : Infinity;
  const untilEmpty = content * (flower ? FLOWERS[flower.species]!.nectar : 1) * ENERGY.sap;
  step.showRest(Math.min(untilFed, untilEmpty), gained);
  if (untilFed > 0 && untilEmpty > 0) return;
  if (!untilEmpty && !entity.bot) entity.drained.nectar = target;
  step.reselect();
  if (untilFed) step.endLoad('nectar', 'empty');
  else step.endLoad('energy', 'full');
}
