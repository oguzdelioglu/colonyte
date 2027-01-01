// Work of the hornets, and of robber bees: robbing honey, drinking, and feeding the larvae in the nest.
import { WORK } from '../../shared/rules.ts';
import { note } from '../game/notebook.ts';
import type { WorkStep } from './work-step.ts';

const MAX_NEST_SUGAR = 200;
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
    game.nest.sugar = Math.min(MAX_NEST_SUGAR, game.nest.sugar + levels * 1.5);
    game.gain(entity, 'guard', 4 * factor);
    game.count(entity, 'loot', 1);
    game.combat.alarm(entity.body.x, entity.body.y, entity.body.z, null);
  }
  step.reselect();
}

/** Brings prey to the larvae. */
export function feedNest(step: WorkStep) {
  if (!step.advanceUnit(WORK.nest, 'nurse')) return;
  step.game.feedNest(step.entity);
  step.reselect();
}

/** Drinks the sweet secretion that the larvae give in return for prey. */
export function drinkSecretion(step: WorkStep) {
  const { game, entity, dt } = step;
  const amount = Math.min(game.nest.sugar, dt * 9);
  game.nest.sugar -= amount;
  entity.energy = Math.min(100, entity.energy + amount * 2);
  entity.hp = Math.min(100, entity.hp + dt * 5);
  game.count(entity, 'sap', amount * 2);
  entity.workProgress = entity.energy / 100;
  if (entity.energy >= 97 || game.nest.sugar < 1) step.reselect();
}

/** Drinks from a flower, or from a tree, which never runs dry. */
export function drinkSap(step: WorkStep) {
  const { game, entity, target, dt } = step;
  const flower = game.world.flowers[target];
  const amount = flower ? game.flora.sip(target, dt * 0.5) : dt * 0.28;
  if (flower && amount > 0) note(entity, 'flower', flower.species);
  entity.energy = Math.min(100, entity.energy + amount * 9);
  game.count(entity, 'sap', amount * 9);
  entity.workProgress = entity.energy / 100;
  if (amount < 1e-5 || entity.energy >= 97) step.reselect();
}
