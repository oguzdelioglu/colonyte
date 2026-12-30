// Work on real cells of the comb, and at the entrance of the hive.
import { Cell } from '../../shared/comb.ts';
import { WORK } from '../../shared/rules.ts';
import { send } from '../duty.ts';
import { BASKET_LV, CROP_LV } from './hints.ts';
import type { WorkStep } from './work-step.ts';

const FULL_LEVEL = 15;
/** Levels that a bee unloads per second at skill 1. */
const UNLOAD_RATE = 8;
/** Smaller remains in the crop and in the baskets are dropped. */
const MIN_NECTAR = 0.02;
const MIN_POLLEN = 0.03;
const WAX_PER_LEVEL = 0.011;
/** Levels a player builds per unit of work: with good timing and without. */
const LEVELS_WELL_TIMED = 6;
const LEVELS_HELD = 4;
/** Jelly and energy that one portion of food gives. */
const JELLY_PER_PORTION = 0.18;
const ENERGY_PER_PORTION = 11;

export function cleanCell(step: WorkStep) {
  const { game, ent, target } = step;
  const factor = step.advanceUnit(WORK.clean, 'cleaner');
  if (!factor) return;
  if (game.colony.clean(target)) {
    game.gain(ent, 'cleaner', factor);
    game.count(ent, 'clean', 1);
  }
  step.reselect();
}

/** Loads the dirt of a cell to carry it out of the hive. */
export function takeTrash(step: WorkStep) {
  const { game, ent, target } = step;
  if (!step.advanceUnit(WORK.take, 'cleaner')) return;
  if (game.colony.clean(target)) ent.cargo = 1;
  // the duty now leads outside
  if (ent.duty?.k === 'trash') send(game, ent);
  step.reselect();
}

export function feedLarva(step: WorkStep) {
  const { game, ent, target } = step;
  const factor = step.advanceUnit(WORK.feed, 'nurse');
  if (!factor) return;
  if (game.colony.feed(target)) {
    ent.jelly = Math.max(0, ent.jelly - 0.1);
    game.gain(ent, 'nurse', 1.1 * factor);
    game.count(ent, 'feed', 1);
    game.bond(ent, target);
  }
  step.reselect();
}

export function buildCell(step: WorkStep) {
  if (step.ent.bot) {
    buildAsBot(step);
    return;
  }
  const { game, ent, target } = step;
  const factor = step.advanceUnit(WORK.build, 'builder');
  if (!factor) return;
  const levels = step.isWellTimed ? LEVELS_WELL_TIMED : LEVELS_HELD;
  ent.wax = Math.max(0, ent.wax - WAX_PER_LEVEL * levels);
  if (game.colony.build(target, levels)) {
    game.gain(ent, 'builder', 2.6 * factor);
    game.count(ent, 'build', 1);
  }
  step.reselect();
}

/** Bots build level by level. */
function buildAsBot(step: WorkStep) {
  const { game, ent, target, dt } = step;
  const { colony } = game;
  if (step.completesPortion(dt * 3.2 * ent.skill('builder'))) {
    ent.wax = Math.max(0, ent.wax - WAX_PER_LEVEL);
    if (colony.build(target, 1)) {
      game.gain(ent, 'builder', 2.6);
      game.count(ent, 'build', 1);
      step.reselect();
    } else if (colony.type(target) !== Cell.none || ent.wax < WAX_PER_LEVEL) step.reselect();
  }
  ent.prog = colony.type(target) === Cell.none ? colony.level(target) / FULL_LEVEL : 1;
}

/** Whole levels that are unloaded in this step. */
function unloadedLevels({ ent, dt }: WorkStep): number {
  ent.flow += dt * UNLOAD_RATE * ent.skill('builder');
  const levels = Math.floor(ent.flow);
  if (levels >= 1) ent.flow -= levels;
  return levels;
}

export function storeNectar(step: WorkStep) {
  const { game, ent, target } = step;
  const { colony } = game;
  const levels = unloadedLevels(step);
  if (levels >= 1) {
    const carried = Math.max(1, Math.round(ent.nectar * CROP_LV * ent.cap));
    const stored = colony.store(target, Cell.nectar, Math.min(levels, carried));
    ent.nectar = stored >= carried ? 0 : Math.max(0, ent.nectar - stored / (CROP_LV * ent.cap));
    if (ent.nectar < MIN_NECTAR) ent.nectar = 0;
    game.gain(ent, 'forager', stored * 0.1);
    game.count(ent, 'nectar', stored);
    if (!stored || colony.level(target) >= FULL_LEVEL || !ent.nectar) step.reselect();
  }
  ent.prog = colony.level(target) / FULL_LEVEL;
}

export function storePollen(step: WorkStep) {
  const { game, ent, target } = step;
  const { colony } = game;
  const levels = unloadedLevels(step);
  if (levels >= 1) {
    const carried = Math.max(1, Math.round(ent.pollen * BASKET_LV));
    const stored = colony.store(target, Cell.pollen, Math.min(levels, carried));
    ent.pollen = stored >= carried ? 0 : Math.max(0, ent.pollen - stored / BASKET_LV);
    if (ent.pollen < MIN_POLLEN) ent.pollen = 0;
    game.gain(ent, 'forager', stored * 0.12);
    game.count(ent, 'pollen', stored);
    if (!stored || colony.level(target) >= FULL_LEVEL || !ent.pollen) step.reselect();
  }
  ent.prog = colony.level(target) / FULL_LEVEL;
}

export function eatHoney(step: WorkStep) {
  const { game, ent, target, dt } = step;
  const { colony } = game;
  if (step.completesPortion(dt * 1.8)) {
    if (colony.draw(target, 1)) {
      ent.energy = Math.min(100, ent.energy + ENERGY_PER_PORTION);
      game.count(ent, 'eat', 1);
    }
    if (ent.energy >= 97 || colony.level(target) <= 0) step.reselect();
  }
  ent.prog = ent.energy / 100;
}

/** Pollen turns into royal jelly. */
export function eatPollen(step: WorkStep) {
  const { ent, target, dt } = step;
  const { colony } = step.game;
  if (step.completesPortion(dt * 1.6)) {
    if (colony.draw(target, 1)) ent.jelly = Math.min(1, ent.jelly + JELLY_PER_PORTION);
    if (ent.jelly >= 0.98 || colony.level(target) <= 0) step.reselect();
  }
  ent.prog = ent.jelly;
}

export function ripenHoney(step: WorkStep) {
  const { game, ent, target } = step;
  const factor = step.advanceUnit(WORK.ripen, 'builder');
  if (!factor) return;
  if (game.colony.ripen(target)) {
    game.gain(ent, 'builder', 2 * factor);
    game.count(ent, 'honey', 1);
  }
  step.reselect();
}

/** Water evaporates on the comb and cools the hive. */
export function coolHive(step: WorkStep) {
  const { game, ent, dt } = step;
  const { colony } = game;
  const amount = Math.min(ent.water, dt * 0.35);
  ent.water -= amount;
  colony.cool = Math.min(4, colony.cool + amount * 1.6);
  game.gain(ent, 'forager', amount * 6);
  game.count(ent, 'water', amount);
  ent.prog = 1 - ent.water;
  if (ent.water <= 0.01) {
    ent.water = 0;
    step.reselect();
  }
}

/** Narrows the entrance of the hive against hornets. */
export function applyPropolis(step: WorkStep) {
  const { game, ent, dt } = step;
  const { colony } = game;
  const amount = Math.min(ent.resin, dt * 0.22);
  ent.resin -= amount;
  colony.gate = Math.min(1, colony.gate + amount * 0.16);
  game.gain(ent, 'guard', amount * 9);
  game.count(ent, 'resin', amount);
  ent.prog = colony.gate;
  if (ent.resin <= 0.01) {
    ent.resin = 0;
    step.reselect();
  }
}
