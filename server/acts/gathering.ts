// Work outside: nectar, pollen, water, resin and honeydew.
import { BASKET, CROP } from '../../shared/constants.ts';
import { REST, SIP } from '../../shared/rules.ts';
import { SYNERGY } from '../../shared/synergy.ts';
import { unique } from '../duty.ts';
import type { Entity } from '../entity.ts';
import { note } from '../game/notebook.ts';
import type { Game } from '../game.ts';
import { lookForGold } from './golden-dew.ts';
import { extendHaul } from './haul.ts';
import { RESIN_TRACE } from './hints.ts';
import type { WorkStep } from './work-step.ts';

/** Less than this counts as nothing. */
const NOTHING = 1e-5;
/** Share of the pollen that a bee collects in passing while it drinks. */
const POLLEN_WHILE_DRINKING = 0.35;
/** Flowers of a species this close together count as one site for the dance, in cm. */
const SITE_RADIUS = 260;

/** How fast it gathers. */
const gatheringRate = (entity: Entity) => entity.skill('forager') * (entity.combines('harvest') ? SYNERGY.harvest : 1);

export function gatherNectar(step: WorkStep) {
  const { game, entity, target, dt } = step;
  const { flora, world } = game;
  const wanted = Math.min(
    0.55 * dt * gatheringRate(entity),
    (1 - entity.nectar - entity.water) * CROP * entity.cropFactor,
  );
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
  entity.workProgress = flora.nectar[target]!;
  if (amount <= NOTHING) step.reselect();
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
  collectPollen(game, entity, target, dt);
  const left = game.flora.pollen[target]!;
  entity.workProgress = left;
  if (left < 0.03 || entity.pollen >= 1) step.reselect();
}

/** Pollen clings to the hair and is combed into the baskets, which show the colour of the species that filled them. */
function collectPollen(game: Game, entity: Entity, flowerId: number, seconds: number) {
  if (entity.pollen >= 1 || entity.resin > RESIN_TRACE) return;
  const species = game.world.flowers[flowerId]!.species;
  const size = BASKET * entity.basketFactor;
  const wanted = Math.min(0.6 * seconds * gatheringRate(entity), (1 - entity.pollen) * size);
  const amount = game.flora.gather(flowerId, wanted);
  if (amount <= 0) return;
  visitFlower(game, entity, flowerId);
  if (entity.pollen < 0.06) entity.pollenSp = species;
  entity.resin = 0;
  entity.pollen += amount / size;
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
  entity.water = Math.min(1 - entity.nectar, entity.water + dt * 0.24);
  entity.heat -= dt * 0.35;
  if (entity.energy < SIP) entity.energy = Math.min(SIP, entity.energy + dt * 2.6);
  entity.workProgress = Math.max(entity.water, entity.energy < SIP ? entity.energy / SIP : 0);
  if (entity.water + entity.nectar >= 0.995 && entity.energy >= REST) step.reselect();
}

export function gatherResin(step: WorkStep) {
  const { game, entity, dt } = step;
  entity.resin = Math.min(1, entity.resin + dt * 0.14 * entity.skill('forager'));
  entity.workProgress = entity.resin;
  game.gain(entity, 'forager', dt * 0.12);
  if (entity.resin >= 1) step.reselect();
}

export function gatherDew(step: WorkStep) {
  const { game, entity, dt } = step;
  const amount = Math.min(dt * 0.15 * entity.skill('forager'), 1 - entity.nectar - entity.water);
  entity.nectar += amount;
  entity.energy = Math.min(100, entity.energy + amount * 40);
  game.gain(entity, 'forager', amount * 8);
  game.count(entity, 'dew', amount);
  entity.workProgress = entity.nectar;
  if (amount <= NOTHING) step.reselect();
}
