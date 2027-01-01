// Work on real cells of the comb, and at the entrance of the hive.
import { Cell, neighbors } from '../../shared/comb.ts';
import { WORK } from '../../shared/rules.ts';
import { send } from '../duty.ts';
import type { Entity } from '../entity.ts';
import { rememberHeirNurse } from '../game/birth.ts';
import { payHaul } from './haul.ts';
import { BASKET_LV, CROP_LV, FED_ENERGY, isUnloading, MIN_NECTAR, MIN_POLLEN, RESIN_TRACE } from './hints.ts';
import type { WorkStep } from './work-step.ts';

const FULL_LEVEL = 15;
/** Levels that a bee unloads per second at skill 1. */
const UNLOAD_RATE = 8;
const WAX_PER_LEVEL = 0.011;
const WAX_PER_REPAIR = 0.05;
/** Levels a player builds per unit of work: with good timing and without. */
const LEVELS_WELL_TIMED = 6;
const LEVELS_HELD = 4;
/** Jelly and energy that one portion of food gives. */
const JELLY_PER_PORTION = 0.18;
const ENERGY_PER_PORTION = 11;
/** With this much royal jelly (0..1) a bee stops eating pollen. */
const ENOUGH_JELLY = 0.98;
/** Levels of honey that a bee takes out of a cell for others. */
const DRAWN_LEVELS = 9;
/** How much a full load of resin narrows the entrance of the hive (0..1). */
const GATE_PER_RESIN = 0.16;

/**
 * The first gift of the hive: with good timing the cell next to it is served as well. That helps the colony and the task,
 * but it teaches nothing.
 */
function serveNextDoor(
  { game, entity, target, isWellTimed }: WorkStep,
  counter: string,
  serve: (cell: number) => boolean,
) {
  if (isWellTimed && entity.hasGift('hive', 0) && neighbors(target).some(serve)) game.count(entity, counter, 1);
}

export function cleanCell(step: WorkStep) {
  const { game, entity, target } = step;
  const { colony } = game;
  const factor = step.advanceUnit(WORK.clean, 'cleaner');
  if (!factor) return;
  if (colony.clean(target)) {
    game.gain(entity, 'cleaner', factor);
    game.count(entity, 'clean', 1);
    serveNextDoor(step, 'clean', (cell) => colony.clean(cell));
  }
  step.reselect();
}

/** Loads the dirt of a cell to carry it out of the hive. */
export function takeTrash(step: WorkStep) {
  const { game, entity, target } = step;
  if (!step.advanceUnit(WORK.take, 'cleaner')) return;
  if (game.colony.clean(target)) entity.cargo = 1;
  // the duty now leads outside
  if (entity.duty?.k === 'trash') send(game, entity);
  step.reselect();
}

export function feedLarva(step: WorkStep) {
  const { game, entity, target } = step;
  const { colony } = game;
  const factor = step.advanceUnit(WORK.feed, 'nurse');
  if (!factor) return;
  if (colony.feed(target)) {
    entity.jelly = Math.max(0, entity.jelly - 0.1);
    game.gain(entity, 'nurse', 1.1 * factor);
    game.count(entity, 'feed', 1);
    game.rememberNurse(entity, target);
    serveNextDoor(step, 'feed', (cell) => colony.feed(cell));
  }
  step.reselect();
}

export function buildCell(step: WorkStep) {
  if (step.entity.bot) {
    buildAsBot(step);
    return;
  }
  const { game, entity, target } = step;
  const factor = step.advanceUnit(WORK.build, 'builder');
  if (!factor) return;
  const { colony } = game;
  const levels = step.isWellTimed ? LEVELS_WELL_TIMED : LEVELS_HELD;
  entity.wax = Math.max(0, entity.wax - WAX_PER_LEVEL * levels);
  if (colony.build(target, levels)) {
    game.gain(entity, 'builder', 2.6 * factor);
    game.count(entity, 'build', 1);
  }
  const unbuilt = (cell: number) => colony.type(cell) === Cell.none && colony.build(cell, levels);
  serveNextDoor(step, 'build', unbuilt);
  step.reselect();
}

/** Bots build level by level. */
function buildAsBot(step: WorkStep) {
  const { game, entity, target, dt } = step;
  const { colony } = game;
  if (step.completesPortion(dt * 3.2 * entity.skill('builder'))) {
    entity.wax = Math.max(0, entity.wax - WAX_PER_LEVEL);
    if (colony.build(target, 1)) {
      game.gain(entity, 'builder', 2.6);
      game.count(entity, 'build', 1);
      step.reselect();
    } else if (colony.type(target) !== Cell.none || entity.wax < WAX_PER_LEVEL) step.reselect();
  }
  entity.workProgress = colony.type(target) === Cell.none ? colony.level(target) / FULL_LEVEL : 1;
}

/** Whole levels that are unloaded in this step. */
function unloadedLevels({ entity, dt }: WorkStep): number {
  entity.flow += dt * UNLOAD_RATE * entity.skill('builder');
  const levels = Math.floor(entity.flow);
  if (levels >= 1) entity.flow -= levels;
  return levels;
}

/** What the bee still carries, in levels of a cell. */
const carriedLevels = ({ nectar, cropFactor, pollen, basketFactor }: Entity) =>
  nectar * CROP_LV * cropFactor + pollen * BASKET_LV * basketFactor;

/** One ring for both loads. before: what the bee has carried at the beginning of the step. */
function goOnUnloading(step: WorkStep, load: 'nectar' | 'pollen', before: number, isCellDone: boolean) {
  const { entity, game, target } = step;
  const left = carriedLevels(entity);
  step.showRest(left, before - left);
  const isStored = !entity[load];
  if (isStored) payHaul(game, entity);
  if (isCellDone || isStored || game.colony.level(target) >= FULL_LEVEL) step.reselect();
  if (isStored) step.endLoad(load, 'stored', isUnloading(entity.hint));
}

export function storeNectar(step: WorkStep) {
  const { game, entity, target } = step;
  const { colony } = game;
  const before = carriedLevels(entity);
  const levels = unloadedLevels(step);
  if (levels >= 1) {
    const fullCrop = CROP_LV * entity.cropFactor;
    const carried = Math.max(1, Math.round(entity.nectar * fullCrop));
    const stored = colony.store(target, Cell.nectar, Math.min(levels, carried));
    // honey that was only borrowed from another cell earns nothing
    const returned = Math.min(stored, Math.ceil(Math.min(entity.drawn, entity.nectar) * fullCrop));
    entity.drawn = Math.max(0, entity.drawn - returned / fullCrop);
    entity.nectar = stored >= carried ? 0 : Math.max(0, entity.nectar - stored / fullCrop);
    if (entity.nectar < MIN_NECTAR) entity.nectar = 0;
    if (stored > returned) {
      game.gain(entity, 'forager', (stored - returned) * 0.1);
      game.count(entity, 'nectar', stored - returned);
    }
    goOnUnloading(step, 'nectar', before, !stored);
  }
}

export function storePollen(step: WorkStep) {
  const { game, entity, target } = step;
  const { colony } = game;
  const before = carriedLevels(entity);
  const levels = unloadedLevels(step);
  if (levels >= 1) {
    const fullLoad = BASKET_LV * entity.basketFactor;
    const carried = Math.max(1, Math.round(entity.pollen * fullLoad));
    const stored = colony.store(target, Cell.pollen, Math.min(levels, carried));
    entity.pollen = stored >= carried ? 0 : Math.max(0, entity.pollen - stored / fullLoad);
    if (entity.pollen < MIN_POLLEN) entity.pollen = 0;
    game.gain(entity, 'forager', stored * 0.12);
    game.count(entity, 'pollen', stored);
    goOnUnloading(step, 'pollen', before, !stored);
  }
}

/** Fills the crop from a cell, to pass the honey on to others. */
export function drawHoney(step: WorkStep) {
  const { game, entity, target } = step;
  if (!step.advanceUnit(WORK.draw, 'nurse')) return;
  const share = game.colony.draw(target, DRAWN_LEVELS) / (CROP_LV * entity.cropFactor);
  entity.nectar = Math.min(1 - entity.water, entity.nectar + share);
  entity.drawn = Math.min(entity.nectar, entity.drawn + share);
  step.reselect();
}

export function eatHoney(step: WorkStep) {
  const { game, entity, target, dt } = step;
  const { colony } = game;
  if (step.completesPortion(dt * 1.8)) {
    if (colony.draw(target, 1)) {
      entity.energy = Math.min(100, entity.energy + ENERGY_PER_PORTION);
      game.count(entity, 'eat', 1);
    }
    const isFed = entity.energy >= FED_ENERGY;
    if (isFed || colony.level(target) <= 0) step.reselect();
    if (isFed) step.endLoad('energy', 'full');
  }
  entity.workProgress = entity.energy / 100;
}

/** Pollen turns into royal jelly. */
export function eatPollen(step: WorkStep) {
  const { entity, target, dt } = step;
  const { colony } = step.game;
  if (step.completesPortion(dt * 1.6)) {
    if (colony.draw(target, 1)) entity.jelly = Math.min(1, entity.jelly + JELLY_PER_PORTION);
    const isFull = entity.jelly >= ENOUGH_JELLY;
    if (isFull || colony.level(target) <= 0) step.reselect();
    if (isFull) step.endLoad('jelly', 'full');
  }
  entity.workProgress = entity.jelly;
}

export function ripenHoney(step: WorkStep) {
  const { game, entity, target } = step;
  const { colony } = game;
  const factor = step.advanceUnit(WORK.ripen, 'builder');
  if (!factor) return;
  if (colony.ripen(target)) {
    game.gain(entity, 'builder', 2 * factor);
    game.count(entity, 'honey', 1);
    serveNextDoor(step, 'honey', (cell) => colony.ripen(cell));
  }
  step.reselect();
}

/** Mends the broken walls of a worn cell with wax. */
export function repairCell(step: WorkStep) {
  const { game, entity, target } = step;
  const { colony } = game;
  const factor = step.advanceUnit(WORK.repair, 'builder');
  if (!factor) return;
  if (colony.repair(target)) {
    entity.wax = Math.max(0, entity.wax - WAX_PER_REPAIR);
    game.gain(entity, 'builder', 1.8 * factor);
    game.count(entity, 'repair', 1);
    serveNextDoor(step, 'repair', (cell) => colony.repair(cell));
  }
  step.reselect();
}

/** Royal jelly for a young queen, who grows up faster with it. */
export function feedHeir(step: WorkStep) {
  const { game, entity, target } = step;
  const factor = step.advanceUnit(WORK.royal, 'nurse');
  if (!factor) return;
  if (game.colony.succession.nourish(target)) {
    entity.jelly = Math.max(0, entity.jelly - 0.1);
    game.gain(entity, 'nurse', 1.8 * factor);
    game.count(entity, 'royal', 1);
    rememberHeirNurse(game, entity);
  }
  step.reselect();
}

/** In a frosty night the honey of one cell is worth so many seconds of shivering. */
const WARM_MEAL = 5;

/** Winter: opens a sealed cell for the bees that keep the cluster warm. */
export function uncapCell(step: WorkStep) {
  const { game, entity, target } = step;
  const { colony } = game;
  const factor = step.advanceUnit(WORK.uncap, 'builder');
  if (!factor) return;
  if (colony.uncap(target)) {
    game.gain(entity, 'builder', 1.2 * factor);
    game.count(entity, 'uncap', 1);
    game.events.contribute(entity, 'warm', 0, WARM_MEAL);
    serveNextDoor(step, 'uncap', (cell) => colony.uncap(cell));
  }
  step.reselect();
}

/** Winter: clears the snow out of the entrance. */
export function shovelSnow(step: WorkStep) {
  const { game, entity } = step;
  const factor = step.advanceUnit(WORK.snow, 'cleaner');
  if (!factor) return;
  if (game.winter.shovel()) {
    game.gain(entity, 'cleaner', 1.8 * factor);
    game.count(entity, 'snow', 1);
  }
  step.reselect();
}

/** Water evaporates on the comb and cools the hive. */
export function coolHive(step: WorkStep) {
  const { game, entity, dt } = step;
  const { colony } = game;
  const amount = Math.min(entity.water, dt * 0.35);
  entity.water -= amount;
  colony.cooling = Math.min(4, colony.cooling + amount * 1.6);
  game.gain(entity, 'forager', amount * 6);
  game.count(entity, 'water', amount);
  step.showRest(entity.water, amount);
  if (entity.water <= 0.01) {
    entity.water = 0;
    step.reselect();
    step.endLoad('water', 'stored');
  }
}

/** Narrows the entrance of the hive against hornets. When it is as narrow as it gets, the resin earns nothing. */
export function applyPropolis(step: WorkStep) {
  const { game, entity, dt } = step;
  const { colony } = game;
  const amount = Math.min(entity.resin, dt * 0.22);
  const useful = Math.min(amount, (1 - colony.gate) / GATE_PER_RESIN);
  entity.resin -= amount;
  colony.gate += useful * GATE_PER_RESIN;
  game.gain(entity, 'guard', useful * 9);
  game.count(entity, 'resin', amount);
  step.showRest(entity.resin, amount);
  if (entity.resin <= RESIN_TRACE) {
    entity.resin = 0;
    step.reselect();
    step.endLoad('resin', 'stored');
  }
}
