// The body of a bee: heat, energy, wetness, worn wings, health and age. They decide whether it can fly and how fast it is.

import { Act, Hint, Mode } from '../shared/actions.ts';
import { BOND_GIFTS } from '../shared/bond.ts';
import { BEE_DAY_S, Button, HEAT, Kind, WET } from '../shared/constants.ts';
import { DRIZZLE, type FlightCondition, groundingOf, isShakenOff } from '../shared/grounding.ts';
import { BOON, GIFT } from '../shared/lineage.ts';
import { clamp } from '../shared/rng.ts';
import { WARMTH } from '../shared/rules.ts';
import { SURGE } from '../shared/surge.ts';
import { SYNERGY } from '../shared/synergy.ts';
import { HIVE } from '../shared/world.ts';
import { USUAL_CARE } from './colony.ts';
import type { Entity } from './entity.ts';
import { isLearning } from './game/newcomers.ts';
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
/** What a shivering bee gives to the cluster per second, °C. The bots are only there to keep themselves warm. */
const CLUSTER_WARMTH = 0.045;
const CLUSTER_WARMTH_OF_BOTS = 0.002;
/** The queen loses so much energy per second, and never falls below the first value while there are stores like these. */
const QUEEN_HUNGER = 0.14;
const COURT_FOOD = 900;
const STARVING_QUEEN = 12;
/** A bee recovers when it has not been hurt for this long. */
const RECOVERY_DELAY_SECONDS = 6;
/** Health lost for every day beyond the natural life span. */
const OLD_AGE_LOSS_PER_DAY = 45;
const SHELTER_CHECK_TICKS = 10;
/** Below this air temperature the muscles of a flying or shivering bee work harder, °C. */
const COLD_AIR = 14;
/** The harder work makes up for this share of the missing warmth, up to a limit in °C. */
const COLD_EFFORT = 0.85;
const MAX_COLD_EFFORT = 14;
/** Body temperatures at which a bee is comfortable, °C. An inherited endurance draws the balance towards them. */
const COMFORT = [34, 39] as const;
/** A bee on foot in the cold gets this share of that. */
const COLD_EFFORT_ON_FOOT = 0.6;
/** Two things keep a cold bee outside ready to fly, °C: its muscles while it works, and the sun at noon. */
const WORK_HEAT = 15;
const SUN_HEAT = 5;
/** Who still learns to fly never gets colder than this (°C), and never wetter (0..1). */
const LEARNER_HEAT = HEAT.takeoff + 2;
const LEARNER_WET = 0.5;
/** Time constants of the temperature of the body, in seconds: shivering is the fast way to get warm. */
const INERTIA = { shivering: 3.5, coolingInFlight: 45, cooling: 70, warmingInFlight: 30, warming: 46 } as const;
/** Two bees that press against each other lose less heat, °C. */
const EMBRACE = 5;
/** What a downpour adds to the wetness per second, 0..1. */
const SOAKING = { inFlight: 0.05, onFoot: 0.028, inWater: 0.5 } as const;
/** What each °C of the harder work adds to the energy that a flight uses. */
const COLD_ENERGY_USE = 0.03;
/** Seconds of flight that wear the wings out completely. */
const WING_LIFE_SECONDS = 5900;
/** A flying bee eats from its crop when its energy falls below this value. */
const CROP_MEAL_BELOW = 30;
/** Share of the speed that a body full of venom loses. */
const VENOM_SLOWDOWN = 0.35;
/** Speeds are rounded to this fraction so that client and server calculate with the same value. */
const SPEED_STEPS = 160;

/** What the bee is doing in this step. One object serves every bee, which saves an allocation per tick. */
const activity = {
  isFlying: false,
  isSprinting: false,
  isDancing: false,
  isShivering: false,
  /** so many bodies shiver for it, each as fast as its own: with a friend it is more than one */
  heaters: 0,
  /** a friend warms it, or it warms a friend */
  isEmbraced: false,
  isCosy: false,
  /** on foot, outside */
  isWorking: false,
  isInside: false,
  speed: 0,
  /** extra heat from harder work of the muscles in cold air, °C */
  coldEffort: 0,
  /** weight of everything it carries */
  load: 0,
};
/** What decides whether it can fly. Reused like `activity`. */
const condition: FlightCondition = {
  energy: 0,
  heat: 0,
  wet: 0,
  clingers: 0,
  isStunned: false,
  isRaining: false,
  isFlying: false,
};

/** Advances the body by one step. */
export function live(game: Game, entity: Entity, dt: number) {
  const { body } = entity;
  if (body.mode === Mode.dead) return;
  if (entity.kind === Kind.queen) {
    liveAsQueen(game, entity, dt);
    return;
  }
  if (entity.kind > Kind.hornet) return;
  if (entity.hp <= 0) {
    bleedOut(game, entity, dt);
    return;
  }
  readActivity(game, entity);
  if ((game.tick + entity.id) % SHELTER_CHECK_TICKS === 0) {
    entity.sheltered = entity.inside > 0.35 || game.sheltered(body.x, body.y, body.z);
  }
  if (body.mode === Mode.cell) {
    entity.age += dt / BEE_DAY_S;
    return;
  }
  entity.surgeSeconds = Math.max(0, entity.surgeSeconds - dt);
  updateWetness(game, entity, dt);
  updateHeat(game, entity, dt);
  updateEnergy(entity, dt);
  if (activity.isInside && entity.isBee) fillGlands(entity, dt);
  // while its player is away nothing on the way home wears it out
  if (entity.isUntouchable) {
    updateFlight(game, entity);
    return;
  }
  const overdue = daysOverdue(entity);
  const healthRate = updateHealth(game, entity, overdue, dt);
  if (activity.isFlying) {
    wearWings(entity, dt);
    entity.travel(dt);
  }
  entity.age += dt / BEE_DAY_S;
  entity.dust = Math.max(0, entity.dust - dt * 0.012);
  if (entity.hp <= 0.011 && (healthRate < 0 || overdue > 0)) {
    entity.hp = 0;
    game.fall(entity, null);
    return;
  }
  updateFlight(game, entity);
}

/** Laying eggs makes the queen hungry. Her court keeps her going, but only nurses who bring jelly feed her well. */
function liveAsQueen({ colony }: Game, queen: Entity, dt: number) {
  const journey = queen.bot?.journey;
  queen.speed = journey?.pace ?? 1;
  queen.canFly = !!journey || !!queen.bot?.isReturning;
  queen.shield = journey ? SHIELD_OF_SWARM : 1;
  queen.hp = Math.min(queen.maxHp, queen.hp + dt * 0.5);
  const least = colony.honey + colony.nectar > COURT_FOOD ? USUAL_CARE * 100 : STARVING_QUEEN;
  queen.energy = Math.max(least, queen.energy - dt * QUEEN_HUNGER);
  colony.queenCare = queen.energy / 100;
}

/** A wounded bee dies when its time runs out. Being carried slows this down, and a hornet's grip stops it. */
function bleedOut(game: Game, entity: Entity, dt: number) {
  if (!entity.holder?.isHornet) entity.downSeconds -= dt * (entity.holder ? 0.3 : 1);
  if (entity.downSeconds <= 0) game.die(entity, entity.lastBy);
}

function readActivity(game: Game, entity: Entity) {
  const { mode, vx, vy, vz } = entity.body;
  const speed = Math.sqrt(vx * vx + vy * vy + vz * vz);
  activity.speed = speed;
  activity.isFlying = mode === Mode.fly;
  activity.isSprinting = activity.isFlying && entity.held(Button.sprint) && speed > 30;
  activity.isDancing = mode === Mode.dance;
  activity.isInside = entity.inside > 0.5;
  activity.isWorking = mode === Mode.walk && entity.busy > 0 && !activity.isInside;
  activity.isShivering = isShivering(entity);
  const isWarmed = game.time < entity.warmedUntil && mode === Mode.walk;
  activity.heaters = Number(activity.isShivering) + (isWarmed ? entity.warmedBy : 0);
  activity.isEmbraced = isWarmed || isWarmingFriend(entity);
  activity.isCosy = game.time < entity.cosyUntil;
}

/** Days lived beyond the natural life span. */
const daysOverdue = (entity: Entity) => Math.max(0, entity.age - entity.lifeDays);

// ---- wetness ----

function updateWetness(game: Game, entity: Entity, dt: number) {
  const { wetness } = game.sky;
  const { isFlying, isInside, heaters } = activity;
  const shaken = heaters ? WET.shaken : 0;
  if (entity.body.swim > 0) {
    entity.wet = Math.min(WET.inWater, entity.wet + dt * SOAKING.inWater);
    return;
  }
  const isInRain = wetness > DRIZZLE && !entity.sheltered;
  // from the wings of a good family the rain runs off
  const wettest = Math.min(entity.hasGift('wing', 0) ? GIFT.rain : 1, isLearning(entity) ? LEARNER_WET : 1);
  if (isInRain && entity.wet <= wettest) {
    const soaked = wetness * (isFlying ? SOAKING.inFlight : SOAKING.onFoot);
    entity.wet = Math.min(wettest, clamp(entity.wet + dt * (soaked - shaken)));
  } else {
    entity.wet = clamp(entity.wet - dt * ((isInside ? WET.driesInside : WET.dries) + shaken));
  }
}

// ---- heat ----

/**
 * Shivering warms the body and shakes the wings dry: with its own key, or with the take-off key for as long as cold or wet
 * wings keep the insect from flying.
 */
function isShivering(entity: Entity): boolean {
  const { mode, swim } = entity.body;
  if (mode === Mode.cling) return true;
  if ((mode !== Mode.walk && swim <= 0) || entity.energy <= 0) return false;
  return (
    isWarmingFriend(entity) || entity.held(Button.warm) || (entity.held(Button.up) && isShakenOff(entity.grounding))
  );
}

const isWarmingFriend = (entity: Entity) => entity.busy > 0 && entity.hint === Hint.warm;

function showShivering(entity: Entity) {
  if (entity.body.mode !== Mode.walk || entity.busy === Act.shiver) return;
  if (activity.heaters) {
    if (entity.act === Act.none || entity.act === Act.shiver) entity.setAct(Act.shiver);
  } else if (entity.act === Act.shiver) entity.setAct(Act.none);
}

/** Extra heat in air of this temperature. It keeps a dry bee in the air even in winter. */
const coldEffortIn = (air: number): number => Math.min(MAX_COLD_EFFORT, Math.max(0, COLD_AIR - air) * COLD_EFFORT);

/** How far the muscles warm the body above the air, °C. */
function muscleHeat(): number {
  const { isFlying, isSprinting, heaters, isEmbraced, isWorking, isInside, speed, coldEffort } = activity;
  if (heaters) return 27 + coldEffort + (isEmbraced ? EMBRACE : 0);
  if (isFlying) {
    if (isInside) return 7 + coldEffort;
    return (isSprinting ? 24 : 19) + coldEffort;
  }
  if (isWorking) return 3 + coldEffort;
  if (speed > 1) return isInside ? 3 : 6 + coldEffort * COLD_EFFORT_ON_FOOT;
  return isInside ? 1.5 : 3 + coldEffort * COLD_EFFORT_ON_FOOT;
}

/** How slowly the body follows the balance, as a time constant in seconds. The hair keeps the heat in for a while. */
function heatInertia(isCooling: boolean): number {
  if (activity.heaters) return INERTIA.shivering / activity.heaters;
  if (isCooling)
    return (activity.isFlying ? INERTIA.coolingInFlight : INERTIA.cooling) * (activity.isCosy ? WARMTH.slower : 1);
  return activity.isFlying ? INERTIA.warmingInFlight : INERTIA.warming;
}

function updateHeat(game: Game, entity: Entity, dt: number) {
  showShivering(entity);
  const hasWarmPerk = entity.has('warm');
  const air = activity.isInside ? game.homeTemp(entity) : game.sky.temp;
  activity.coldEffort = coldEffortIn(air);
  let gain = muscleHeat();
  gain += (hasWarmPerk ? 4 : 0) - (hasWarmPerk ? 6.5 : 9) * entity.wet;
  let balance = keepReady(air + gain, entity.sheltered ? 0 : game.sky.sunshine);
  if (balance > COOLING_FROM) {
    // evaporating water cools best, and uses the water up
    const hasWater = entity.water > 0.02;
    balance = COOLING_FROM + (balance - COOLING_FROM) * (hasWater ? 0.08 : 0.2);
    if (activity.heaters) balance = Math.min(balance, 41);
    if (hasWater && balance > 41) entity.water = Math.max(0, entity.water - dt * 0.012);
  }
  balance = towardsComfort(balance, entity.boon('endurance'));
  // the heat ball sets the temperature of the bees that form it
  if (entity.body.mode !== Mode.cling)
    entity.heat += (balance - entity.heat) * (1 - Math.exp(-dt / heatInertia(balance < entity.heat)));
  if (isLearning(entity)) entity.heat = Math.max(entity.heat, LEARNER_HEAT);
  const isInCluster = entity.isBee && activity.isInside && game.sky.temp < CLUSTER_WARMING_BELOW;
  if (activity.isShivering && isInCluster) warmCluster(game, entity, dt);
}

/** What work and sun add to a balance that is too cold. They never make a bee hot. */
function keepReady(balance: number, sunshine: number): number {
  const warmth = (activity.isWorking ? WORK_HEAT : 0) + SUN_HEAT * sunshine;
  return Math.max(balance, Math.min(COMFORT[0], balance + warmth));
}

/** With a full branch of endurance the body ends up a quarter less too cold or too hot. */
function towardsComfort(balance: number, endurance: number): number {
  const nearest = clamp(balance, ...COMFORT);
  return nearest + (balance - nearest) * (1 - BOON.endurance.heat * endurance);
}

/** Share of a blow that reaches the queen through the bees of her swarm. */
const SHIELD_OF_SWARM = 0.45;

function warmCluster(game: Game, entity: Entity, dt: number) {
  game.colony.warmth += dt * (entity.bot ? CLUSTER_WARMTH_OF_BOTS : CLUSTER_WARMTH);
  // about once per second
  if (entity.client && (game.tick & 31) === 0) {
    game.gain(entity, 'nurse', 0.25);
    game.count(entity, 'warm', 1);
    game.events.contribute(entity, 'warm', 0, 1);
  }
}

// ---- energy ----

/** Energy used per second. */
function energyUse(): number {
  const { isFlying, isSprinting, isShivering, isDancing, isInside, speed, load, coldEffort } = activity;
  if (isShivering) return 0.55;
  if (isFlying) return (isSprinting ? 0.9 : 0.28) * (1 + 0.22 * load) * (1 + COLD_ENERGY_USE * coldEffort);
  if (speed > 1 || isDancing) return 0.07;
  return isInside ? 0.018 : 0.035;
}

function updateEnergy(entity: Entity, dt: number) {
  activity.load =
    entity.nectar +
    entity.water +
    entity.pollen * 0.5 +
    entity.resin * 0.4 +
    entity.cargo * 0.5 +
    (entity.holding ? 0.8 : 0);
  const kindFactor = entity.isHornet ? 1.35 : 1;
  const thriftFactor = entity.has('thrift') ? 0.85 : 1;
  const sprintFactor = activity.isSprinting && entity.combines('gale') ? SYNERGY.gale : 1;
  // strong wings save energy in flight, endurance at everything else
  const inheritedFactor = activity.isFlying
    ? 1 - BOON.wing.energy * entity.boon('wing')
    : 1 - BOON.endurance.hunger * entity.boon('endurance');
  const isFree = activity.isFlying && entity.surgeSeconds > 0;
  entity.energy = Math.max(
    0,
    entity.energy - dt * kindFactor * thriftFactor * sprintFactor * inheritedFactor * (isFree ? 0 : energyUse()),
  );
  if (entity.energy < CROP_MEAL_BELOW && entity.nectar > 0 && !activity.isInside) {
    const meal = Math.min(entity.nectar, dt * 0.05);
    entity.nectar -= meal;
    entity.energy += meal * 70;
  }
}

/** Young bees make royal jelly, those of middle age wax. The others make less of both. */
function fillGlands(bee: Entity, dt: number) {
  if (bee.energy > 25) bee.jelly = Math.min(1, bee.jelly + (dt / 90) * (bee.age < 12.5 ? 1 : 0.4));
  if (bee.energy > 40) bee.wax = Math.min(1, bee.wax + (dt / 80) * (bee.age > 11.5 && bee.age < 18.5 ? 2 : 0.6));
}

// ---- health ----

/** Hunger does not kill a player, who can land and recover by resting. */
function starvationRate(entity: Entity): number {
  if (!entity.owner) return 0.7;
  return entity.hp > HUNGER_FLOOR ? 0.35 * (1 - BOON.endurance.hunger * entity.boon('endurance')) : 0;
}

/** Hornets with a strong bond look after each other. */
const careFactor = ({ isHornet, bondBeside }: Entity) =>
  isHornet && bondBeside >= BOND_GIFTS.care.step ? BOND_GIFTS.care.recovery : 1;

/** Health gained per second by a bee that is left in peace. */
function recoveryRate(entity: Entity): number {
  // nobody looks after a robber in a foreign hive
  if (entity.isRival) return 0;
  if (activity.isInside && entity.energy > 25) return entity.has('healer') ? 1.6 : 1.1;
  if (entity.energy > SYNERGY.hearthEnergy && entity.combines('hearth')) return SYNERGY.hearth;
  return entity.energy > 60 ? 0.16 : 0;
}

function causeOfLoss(entity: Entity): string {
  if (entity.energy <= 0) return 'hunger';
  return entity.heat < DEADLY_COLD ? 'cold' : 'heat';
}

/** Changes the health and returns the change per second. `overdue`: days beyond the natural life span. */
function updateHealth(game: Game, entity: Entity, overdue: number, dt: number): number {
  let rate = 0;
  if (entity.energy <= 0) rate -= starvationRate(entity);
  if (entity.heat > DEADLY_HEAT) rate -= (entity.heat - DEADLY_HEAT) * 1.6;
  if (entity.heat < DEADLY_COLD) rate -= 0.35;
  const limit = 100 - overdue * OLD_AGE_LOSS_PER_DAY;
  if (game.time - entity.lastHurt > RECOVERY_DELAY_SECONDS)
    rate += recoveryRate(entity) * careFactor(entity) * (1 + BOON.endurance.recovery * entity.boon('endurance'));
  if (rate > 0 && entity.hp >= limit) rate = 0;
  entity.hp = Math.min(entity.hp + rate * dt, Math.max(limit, 0) + 0.01);
  if (rate < 0) {
    entity.cause = causeOfLoss(entity);
    entity.lastBy = null;
  } else if (overdue > 0 && entity.hp < 20) {
    entity.cause = 'age';
    entity.lastBy = null;
  }
  return rate;
}

// ---- wings, flight and speed ----

function wearWings(entity: Entity, dt: number) {
  const sprintFactor = activity.isSprinting ? 2 : 1;
  const youthFactor = entity.age < 15 ? 1.3 : 1;
  const perkFactor = entity.has('wings') ? 0.75 : 1;
  entity.wear = Math.min(1, entity.wear + (dt * sprintFactor * youthFactor * perkFactor) / WING_LIFE_SECONDS);
}

/** Propolis narrows the entrance of the hive, where a hornet gets stuck. */
function entranceFactor(game: Game, entity: Entity): number {
  const depth = entity.body.z - HIVE.z;
  const isInEntrance =
    entity.isHornet && entity.inside > 0.2 && depth > 26 && depth < 64 && Math.abs(entity.body.x - HIVE.x) < 8;
  return isInEntrance ? 1 - 0.8 * game.colony.gate : 1;
}

function updateFlight(game: Game, entity: Entity) {
  condition.energy = entity.energy;
  condition.heat = entity.heat;
  condition.wet = entity.wet;
  condition.clingers = entity.clingers.size;
  condition.isStunned = entity.stun > 0;
  condition.isRaining = game.sky.wetness > DRIZZLE && !activity.isInside;
  condition.isFlying = activity.isFlying;
  entity.grounding = groundingOf(condition);
  entity.canFly = entity.grounding === null;
  const speed =
    (entity.has('swift') ? 1.06 : 1) *
    (1 + BOON.wing.speed * entity.boon('wing')) *
    (entity.surgeSeconds > 0 ? SURGE.speed : 1) *
    entranceFactor(game, entity) *
    (1 - 0.1 * Math.min(activity.load, 2)) *
    (1 - 0.32 * entity.wear) *
    (1 - 0.3 * entity.wet) *
    (1 - VENOM_SLOWDOWN * entity.venom) *
    (entity.energy < 8 ? 0.78 : 1) *
    (entity.heat < 20 ? 0.62 : 1) *
    (1 - 0.09 * Math.min(8, entity.clingers.size)) *
    (entity.stun > 0 ? 0.4 : 1);
  const canDash =
    !entity.bot && entity.canFly && entity.energy > 4 && !entity.holding && !entity.holder && entity.stun <= 0;
  entity.dash = canDash ? entity.dashCool : 0;
  entity.ownSpeed = clamp(speed, 0.15, 1.5);
  entity.speed = Math.round(clamp(speed * entity.handicap, 0.15, 1.5) * SPEED_STEPS) / SPEED_STEPS;
}
