// The body of a bee: heat, energy, wetness, worn wings, health and age. They decide whether it can fly and how fast it is.

import { Act, Mode } from '../shared/actions.ts';
import { BEE_DAY_S, Btn, HEAT, Kind, LIFE_DAYS } from '../shared/constants.ts';
import { clamp } from '../shared/rng.ts';
import { HIVE } from '../shared/world.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

/** Hunger does not take the health of a player below this value. */
export const HUNGER_FLOOR = 15;

/** Body temperatures outside this range cost health, °C. */
const DEADLY_HEAT = 43.5;
const DEADLY_COLD = 9;
/** From this body temperature on, cooling works against a further rise, °C. */
const COOLING_FROM = 40;
/** Warming the winter cluster counts only below this outside temperature, °C. */
const CLUSTER_WARMING_BELOW = 14;
/** A bee recovers when it has not been hurt for this long. */
const RECOVERY_DELAY_SECONDS = 6;
/** Health lost for every day beyond the natural life span. */
const OLD_AGE_LOSS_PER_DAY = 45;
const SHELTER_CHECK_TICKS = 10;
/** Seconds of flight that wear the wings out completely. */
const WING_LIFE_SECONDS = 5900;
/** A flying bee eats from its crop when its energy falls below this value. */
const CROP_MEAL_BELOW = 30;
/** Speeds are rounded to this fraction so that client and server calculate with the same value. */
const SPEED_STEPS = 160;
/** With this many bees clinging to it, nobody can fly. */
const CLINGERS_THAT_GROUND = 5;

/** What the bee is doing in this step. One object serves every bee, which saves an allocation per tick. */
const activity = {
  isFlying: false,
  isSprinting: false,
  isDancing: false,
  isShivering: false,
  isInside: false,
  speed: 0,
  /** weight of everything it carries */
  load: 0,
};

/** Advances the body by one step. */
export function live(game: Game, ent: Ent, dt: number) {
  const { body } = ent;
  if (body.mode === Mode.dead) return;
  if (ent.kind === Kind.queen) {
    liveAsQueen(ent, dt);
    return;
  }
  if (ent.kind > Kind.hornet) return;
  if (ent.hp <= 0) {
    bleedOut(game, ent, dt);
    return;
  }
  readActivity(ent);
  if ((game.tick + ent.id) % SHELTER_CHECK_TICKS === 0) {
    ent.sheltered = ent.inside > 0.35 || game.sheltered(body.x, body.y, body.z);
  }
  if (body.mode === Mode.cell) {
    ent.age += dt / BEE_DAY_S;
    return;
  }
  updateWetness(game, ent, dt);
  updateHeat(game, ent, dt);
  updateEnergy(ent, dt);
  if (activity.isInside && ent.isBee) fillGlands(ent, dt);
  const overdue = daysOverdue(ent);
  const healthRate = updateHealth(game, ent, overdue, dt);
  if (activity.isFlying) {
    wearWings(ent, dt);
    ent.travel(dt);
  }
  ent.age += dt / BEE_DAY_S;
  ent.dust = Math.max(0, ent.dust - dt * 0.012);
  if (ent.hp <= 0.011 && (healthRate < 0 || overdue > 0)) {
    ent.hp = 0;
    game.fall(ent, null);
    return;
  }
  updateFlight(game, ent);
}

/** Laying eggs makes the queen hungry, so the nurses always have work. */
function liveAsQueen(queen: Ent, dt: number) {
  queen.speed = 1;
  queen.canFly = false;
  queen.hp = Math.min(queen.maxHp, queen.hp + dt * 0.5);
  queen.energy = Math.max(20, queen.energy - dt * 0.08);
}

/** A wounded bee dies when its time runs out. Being carried slows this down, and a hornet's grip stops it. */
function bleedOut(game: Game, ent: Ent, dt: number) {
  if (!ent.holder?.isHornet) ent.downT -= dt * (ent.holder ? 0.3 : 1);
  if (ent.downT <= 0) game.die(ent, ent.lastBy);
}

function readActivity(ent: Ent) {
  const { mode, vx, vy, vz } = ent.body;
  const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
  activity.speed = speed;
  activity.isFlying = mode === Mode.fly;
  activity.isSprinting = activity.isFlying && ent.held(Btn.sprint) && speed > 30;
  activity.isDancing = mode === Mode.dance;
  activity.isInside = ent.inside > 0.5;
}

/** Days lived beyond the natural life span. */
const daysOverdue = (ent: Ent) => Math.max(0, ent.age - LIFE_DAYS);

// ---- wetness ----

function updateWetness(game: Game, ent: Ent, dt: number) {
  const { wetness } = game.sky;
  if (wetness > 0.05 && !ent.sheltered) {
    ent.wet = clamp(ent.wet + dt * wetness * (activity.isFlying ? 0.05 : 0.028));
  } else {
    ent.wet = clamp(ent.wet - dt * (activity.isInside ? 0.06 : 0.024));
  }
  if (ent.body.swim > 0) ent.wet = Math.min(1, ent.wet + dt * 0.5);
}

// ---- heat ----

/** Shivering warms the body: with its own key, or with the take-off key while too cold to fly. */
function isShivering(ent: Ent): boolean {
  const { mode } = ent.body;
  if (mode === Mode.cling) return true;
  if (mode !== Mode.walk || ent.energy <= 1) return false;
  return ent.held(Btn.warm) || (ent.heat < HEAT.takeoff && ent.held(Btn.up));
}

function showShivering(ent: Ent) {
  if (ent.body.mode !== Mode.walk) return;
  if (activity.isShivering) {
    if (ent.act === Act.none || ent.act === Act.shiver) ent.setAct(Act.shiver);
  } else if (ent.act === Act.shiver) ent.setAct(Act.none);
}

/** How far the muscles warm the body above the air, °C. */
function muscleHeat(): number {
  const { isFlying, isSprinting, isShivering, isInside, speed } = activity;
  if (isFlying) {
    if (isInside) return 7;
    return isSprinting ? 24 : 19;
  }
  if (isShivering) return 27;
  if (speed > 1) return isInside ? 3 : 6;
  return isInside ? 1.5 : 3;
}

/** How slowly the body follows the balance, as a time constant in seconds. */
function heatInertia(): number {
  if (activity.isShivering) return 13;
  return activity.isFlying ? 30 : 46;
}

function updateHeat(game: Game, ent: Ent, dt: number) {
  activity.isShivering = isShivering(ent);
  showShivering(ent);
  const hasWarmPerk = ent.has('warm');
  const air = activity.isInside ? game.homeTemp(ent) : game.sky.temp;
  let gain = muscleHeat();
  gain += (hasWarmPerk ? 4 : 0) - (hasWarmPerk ? 6.5 : 9) * ent.wet;
  let balance = air + gain;
  if (balance > COOLING_FROM) {
    // evaporating water cools best, and uses the water up
    const hasWater = ent.water > 0.02;
    balance = COOLING_FROM + (balance - COOLING_FROM) * (hasWater ? 0.08 : 0.2);
    if (activity.isShivering) balance = Math.min(balance, 41);
    if (hasWater && balance > 41) ent.water = Math.max(0, ent.water - dt * 0.012);
  }
  // the heat ball sets the temperature of the bees that form it
  if (ent.body.mode !== Mode.cling) ent.heat += (balance - ent.heat) * (1 - Math.exp(-dt / heatInertia()));
  if (activity.isShivering && activity.isInside && game.sky.temp < CLUSTER_WARMING_BELOW) warmCluster(game, ent, dt);
}

function warmCluster(game: Game, ent: Ent, dt: number) {
  game.colony.heatWork += dt * 0.03;
  // about once per second
  if (ent.client && (game.tick & 31) === 0) {
    game.gain(ent, 'nurse', 0.25);
    game.count(ent, 'warm', 1);
  }
}

// ---- energy ----

/** Energy used per second. */
function energyUse(): number {
  const { isFlying, isSprinting, isShivering, isDancing, isInside, speed, load } = activity;
  if (isFlying) return (isSprinting ? 0.9 : 0.28) * (1 + 0.22 * load);
  if (isShivering) return 0.55;
  if (speed > 1 || isDancing) return 0.07;
  return isInside ? 0.018 : 0.035;
}

function updateEnergy(ent: Ent, dt: number) {
  activity.load =
    ent.nectar + ent.water + ent.pollen * 0.5 + ent.resin * 0.4 + ent.cargo * 0.5 + (ent.holding ? 0.8 : 0);
  const kindFactor = ent.isHornet ? 1.35 : 1;
  const thriftFactor = ent.has('thrift') ? 0.85 : 1;
  ent.energy = Math.max(0, ent.energy - dt * kindFactor * thriftFactor * energyUse());
  if (ent.energy < CROP_MEAL_BELOW && ent.nectar > 0 && !activity.isInside) {
    const meal = Math.min(ent.nectar, dt * 0.05);
    ent.nectar -= meal;
    ent.energy += meal * 70;
  }
}

/** Young bees make royal jelly, those of middle age wax. The others make less of both. */
function fillGlands(bee: Ent, dt: number) {
  if (bee.energy > 25) bee.jelly = Math.min(1, bee.jelly + (dt / 90) * (bee.age < 12.5 ? 1 : 0.4));
  if (bee.energy > 40) bee.wax = Math.min(1, bee.wax + (dt / 80) * (bee.age > 11.5 && bee.age < 18.5 ? 2 : 0.6));
}

// ---- health ----

/** Hunger does not kill a player, who can land and recover by resting. */
function starvationRate(ent: Ent): number {
  if (!ent.owner) return 0.7;
  return ent.hp > HUNGER_FLOOR ? 0.35 : 0;
}

/** Health gained per second by a bee that is left in peace. */
function recoveryRate(ent: Ent): number {
  if (activity.isInside && ent.energy > 25) return ent.has('healer') ? 1.6 : 1.1;
  return ent.energy > 60 ? 0.16 : 0;
}

function causeOfLoss(ent: Ent): string {
  if (ent.energy <= 0) return 'hunger';
  return ent.heat < DEADLY_COLD ? 'cold' : 'heat';
}

/** Changes the health and returns the change per second. `overdue`: days beyond the natural life span. */
function updateHealth(game: Game, ent: Ent, overdue: number, dt: number): number {
  let rate = 0;
  if (ent.energy <= 0) rate -= starvationRate(ent);
  if (ent.heat > DEADLY_HEAT) rate -= (ent.heat - DEADLY_HEAT) * 1.6;
  if (ent.heat < DEADLY_COLD) rate -= 0.35;
  const limit = 100 - overdue * OLD_AGE_LOSS_PER_DAY;
  if (game.time - ent.lastHurt > RECOVERY_DELAY_SECONDS) rate += recoveryRate(ent);
  if (rate > 0 && ent.hp >= limit) rate = 0;
  ent.hp = Math.min(ent.hp + rate * dt, Math.max(limit, 0) + 0.01);
  if (rate < 0) {
    ent.cause = causeOfLoss(ent);
    ent.lastBy = null;
  } else if (overdue > 0 && ent.hp < 20) {
    ent.cause = 'age';
    ent.lastBy = null;
  }
  return rate;
}

// ---- wings, flight and speed ----

function wearWings(ent: Ent, dt: number) {
  const sprintFactor = activity.isSprinting ? 2 : 1;
  const youthFactor = ent.age < 15 ? 1.3 : 1;
  const perkFactor = ent.has('wings') ? 0.75 : 1;
  ent.wear = Math.min(1, ent.wear + (dt * sprintFactor * youthFactor * perkFactor) / WING_LIFE_SECONDS);
}

/** Propolis narrows the entrance of the hive, where a hornet gets stuck. */
function entranceFactor(game: Game, ent: Ent): number {
  const depth = ent.body.z - HIVE.z;
  const isInEntrance =
    ent.isHornet && ent.inside > 0.2 && depth > 26 && depth < 64 && Math.abs(ent.body.x - HIVE.x) < 8;
  return isInEntrance ? 1 - 0.8 * game.colony.gate : 1;
}

function updateFlight(game: Game, ent: Ent) {
  ent.canFly =
    ent.energy > 0 &&
    ent.wet < 0.8 &&
    ent.heat > (activity.isFlying ? HEAT.sustain : HEAT.takeoff) &&
    ent.clingers.size < CLINGERS_THAT_GROUND &&
    ent.stun <= 0;
  const speed =
    (ent.has('swift') ? 1.06 : 1) *
    entranceFactor(game, ent) *
    (1 - 0.1 * Math.min(activity.load, 2)) *
    (1 - 0.32 * ent.wear) *
    (1 - 0.3 * ent.wet) *
    (ent.energy < 8 ? 0.78 : 1) *
    (ent.heat < 20 ? 0.62 : 1) *
    (1 - 0.09 * Math.min(8, ent.clingers.size)) *
    (ent.stun > 0 ? 0.4 : 1);
  const canDash = !ent.bot && ent.canFly && ent.energy > 4 && !ent.holding && !ent.holder && ent.stun <= 0;
  ent.dash = canDash ? ent.dashCool : 0;
  ent.speed = Math.round(clamp(speed, 0.15, 1.5) * SPEED_STEPS) / SPEED_STEPS;
}
