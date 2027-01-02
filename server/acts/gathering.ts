// Work outside: nectar, pollen, water, resin and honeydew.
import type { Load } from '../../shared/actions.ts';
import { BASKET, CROP } from '../../shared/constants.ts';
import { REST, SIP } from '../../shared/rules.ts';
import { SYNERGY } from '../../shared/synergy.ts';
import { FLOWERS } from '../../shared/world.ts';
import { unique } from '../duty.ts';
import type { Entity } from '../entity.ts';
import { note } from '../game/notebook.ts';
import type { Game } from '../game.ts';
import { lookForGold } from './golden-dew.ts';
import { extendHaul } from './haul.ts';
import { EMPTY_FLOWER, FULL_LOAD, isFlowerWork, RESIN_TRACE } from './hints.ts';
import type { WorkStep } from './work-step.ts';

/** Units of nectar and of pollen that a bee gets out of a flower per second at skill 1. */
const SIPPING = 0.55;
const COLLECTING = 0.6;
/** What a thirsty bee drinks per second, and the energy that gives it. */
const DRINKING = { water: 0.24, energy: 2.6 } as const;
/** Honeydew that a bee licks up per second at skill 1. */
const LICKING = 0.15;
/** Resin that it scrapes off per second at skill 1. */
const SCRAPING = 0.14;
/** Share of the pollen that a bee collects in passing while it drinks. */
const POLLEN_WHILE_DRINKING = 0.35;
/** Flowers of a species this close together count as one site for the dance, in cm. */
const SITE_RADIUS = 260;

/** How fast it gathers. */
export const gatheringRate = (entity: Entity) =>
  entity.skill('forager') * (entity.combines('harvest') ? SYNERGY.harvest : 1);

const isCropFull = ({ nectar, water }: Entity) => nectar + water >= FULL_LOAD;

type Food = 'nectar' | 'pollen';

const roomFor = (food: Food, entity: Entity) =>
  food === 'nectar'
    ? (1 - entity.nectar - entity.water) * CROP * entity.cropFactor
    : (1 - entity.pollen) * BASKET * entity.basketFactor;

/** What the bee still gets here: the flower gives no more, or there is no more room for it. */
function unitsLeft({ game, entity, target }: WorkStep, food: Food): number {
  if (entity.drained[food] === target || (food === 'pollen' && entity.resin > RESIN_TRACE)) return 0;
  const content = Math.max(0, game.flora[food][target]! - EMPTY_FLOWER);
  return Math.min(content * FLOWERS[game.world.flowers[target]!.species]![food], roomFor(food, entity));
}

/** One ring for the whole flower: it is full when the bee has got all the nectar and all the pollen that it can get. */
function showFlower(step: WorkStep) {
  const rate = gatheringRate(step.entity);
  const drinking = unitsLeft(step, 'nectar') / (SIPPING * rate);
  const inPassing = drinking * COLLECTING * rate * POLLEN_WHILE_DRINKING;
  const collecting = Math.max(0, unitsLeft(step, 'pollen') - inPassing) / (COLLECTING * rate);
  step.showRest(drinking + collecting, step.dt);
}

/** There is no more of this, or no more room for it. The bee may go on with what else the flower has. */
function endAtFlower(step: WorkStep, food: Food, isFull: boolean) {
  const { entity, target } = step;
  if (!isFull && !entity.bot) entity.drained[food] = target;
  showFlower(step);
  step.reselect();
  step.endLoad(food, isFull ? 'full' : 'empty', isFlowerWork(entity.hint) && entity.hintTarget === target);
}

/** The bee can carry no more. */
function endFull(step: WorkStep, load: Load) {
  step.reselect();
  step.endLoad(load, 'full');
}

export function gatherNectar(step: WorkStep) {
  const { game, entity, target, dt } = step;
  const { flora, world } = game;
  entity.drained.nectar = -1;
  const wanted = Math.min(SIPPING * dt * gatheringRate(entity), roomFor('nectar', entity));
  const amount = flora.sip(target, wanted);
  entity.nectar += amount / (CROP * entity.cropFactor);
  entity.energy = Math.min(100, entity.energy + amount * 9);
  collectPollen(game, entity, target, dt * POLLEN_WHILE_DRINKING);
  game.gain(entity, 'forager', amount * 1.2);
  if (amount > 0) {
    visitFlower(game, entity, target);
    rememberSite(game, entity, target, amount);
    game.count(entity, 'sip', amount);
    game.events.contribute(entity, 'sip', world.flowers[target]!.zone, amount);
  }
  if (isCropFull(entity) || unitsLeft(step, 'nectar') <= 0) endAtFlower(step, 'nectar', isCropFull(entity));
  else showFlower(step);
}

/** The site grows as long as the bee stays with the same species in the same area. */
function rememberSite({ world }: Game, entity: Entity, flowerId: number, amount: number) {
  const { x, z, species } = world.flowers[flowerId]!;
  const { site } = entity;
  const isSameSite = site && site.sp === species && Math.hypot(site.x - x, site.z - z) < SITE_RADIUS;
  entity.site = { x, z, sp: species, q: (isSameSite ? site.q : 0) + amount };
}

export function gatherPollen(step: WorkStep) {
  const { game, entity, target, dt } = step;
  entity.drained.pollen = -1;
  collectPollen(game, entity, target, dt);
  const isFull = entity.pollen >= FULL_LOAD;
  if (isFull || unitsLeft(step, 'pollen') <= 0) endAtFlower(step, 'pollen', isFull);
  else showFlower(step);
}

/** Pollen clings to the hair and is combed into the baskets, which show the colour of the species that filled them. */
function collectPollen(game: Game, entity: Entity, flowerId: number, seconds: number) {
  if (entity.pollen >= FULL_LOAD || entity.resin > RESIN_TRACE) return;
  const species = game.world.flowers[flowerId]!.species;
  const wanted = Math.min(COLLECTING * seconds * gatheringRate(entity), roomFor('pollen', entity));
  const amount = game.flora.gather(flowerId, wanted);
  if (amount <= 0) return;
  visitFlower(game, entity, flowerId);
  if (entity.pollen < 0.06) entity.pollenSp = species;
  entity.resin = 0;
  entity.pollen += amount / (BASKET * entity.basketFactor);
  entity.dust = Math.min(1, entity.dust + amount * 0.4);
  game.gain(entity, 'forager', amount * 1.2);
  game.count(entity, 'gather', amount);
}

/** Counts a new flower for pollination and its species for tasting. */
function visitFlower(game: Game, entity: Entity, flowerId: number) {
  if (entity.lastFlower === flowerId) return;
  entity.lastFlower = flowerId;
  const { zone, species } = game.world.flowers[flowerId]!;
  game.count(entity, 'flowers', 1);
  note(entity, 'flower', species);
  extendHaul(game, entity, flowerId);
  lookForGold(game, entity, flowerId);
  if (entity.duty?.k === 'field' && zone === entity.duty.zone) unique(game, entity, 'field', flowerId);
  unique(game, entity, 'taste', species);
}

/** Water for the hive, which also refreshes the bee. */
export function drinkWater(step: WorkStep) {
  const { entity, dt } = step;
  entity.water = Math.min(1 - entity.nectar, entity.water + dt * DRINKING.water);
  entity.heat -= dt * 0.35;
  if (entity.energy < SIP) entity.energy = Math.min(SIP, entity.energy + dt * DRINKING.energy);
  // in seconds: until the crop is full, or until a weak bee has recovered
  const untilFull = (1 - entity.nectar - entity.water) / DRINKING.water;
  const untilRested = Math.max(0, REST - entity.energy) / DRINKING.energy;
  step.showRest(Math.max(untilFull, untilRested), dt);
  if (isCropFull(entity) && !untilRested) endFull(step, 'water');
}

export function gatherResin(step: WorkStep) {
  const { game, entity, dt } = step;
  const amount = Math.min(1 - entity.resin, dt * SCRAPING * entity.skill('forager'));
  entity.resin += amount;
  game.gain(entity, 'forager', dt * 0.12);
  step.showRest(1 - entity.resin, amount);
  if (entity.resin >= FULL_LOAD) endFull(step, 'resin');
}

export function gatherDew(step: WorkStep) {
  const { game, entity, dt } = step;
  const amount = Math.min(dt * LICKING * entity.skill('forager'), 1 - entity.nectar - entity.water);
  entity.nectar += amount;
  entity.energy = Math.min(100, entity.energy + amount * 40);
  game.gain(entity, 'forager', amount * 8);
  game.count(entity, 'dew', amount);
  step.showRest(1 - entity.nectar - entity.water, amount);
  if (isCropFull(entity)) endFull(step, 'nectar');
}
