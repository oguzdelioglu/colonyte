// Work of the hornets: robbing honey, drinking, and feeding the larvae in the nest.
import { WORK } from '../../shared/rules.ts';
import type { WorkStep } from './work-step.ts';

const MAX_NEST_SUGAR = 200;
/** Honey levels taken from a cell at once. */
const LOOT_LEVELS = 6;

/** Takes honey from the comb, which alarms the hive. */
export function lootHoney(step: WorkStep) {
  const { game, ent, target } = step;
  const factor = step.advanceUnit(WORK.loot, 'guard');
  if (!factor) return;
  const levels = game.colony.draw(target, LOOT_LEVELS);
  if (levels > 0) {
    ent.energy = Math.min(100, ent.energy + levels * 3);
    game.nest.sugar = Math.min(MAX_NEST_SUGAR, game.nest.sugar + levels * 1.5);
    game.gain(ent, 'guard', 4 * factor);
    game.count(ent, 'loot', 1);
    game.combat.alarm(ent.body.x, ent.body.y, ent.body.z, null);
  }
  step.reselect();
}

/** Brings prey to the larvae. */
export function feedNest(step: WorkStep) {
  if (!step.advanceUnit(WORK.nest, 'nurse')) return;
  step.game.feedNest(step.ent);
  step.reselect();
}

/** Drinks the sweet secretion that the larvae give in return for prey. */
export function drinkSecretion(step: WorkStep) {
  const { game, ent, dt } = step;
  const amount = Math.min(game.nest.sugar, dt * 9);
  game.nest.sugar -= amount;
  ent.energy = Math.min(100, ent.energy + amount * 2);
  ent.hp = Math.min(100, ent.hp + dt * 5);
  game.count(ent, 'sap', amount * 2);
  ent.prog = ent.energy / 100;
  if (ent.energy >= 97 || game.nest.sugar < 1) step.reselect();
}

/** Drinks from a flower, or from a tree, which never runs dry. */
export function drinkSap(step: WorkStep) {
  const { game, ent, target, dt } = step;
  const isFlower = target < game.world.flowers.length;
  const amount = isFlower ? game.flora.sip(target, dt * 0.5) : dt * 0.28;
  ent.energy = Math.min(100, ent.energy + amount * 9);
  game.count(ent, 'sap', amount * 9);
  ent.prog = ent.energy / 100;
  if (amount < 1e-5 || ent.energy >= 97) step.reselect();
}
