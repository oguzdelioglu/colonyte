// Work outside: nectar, pollen, water, resin and honeydew.
import { BASKET, CROP } from '../../shared/constants.ts';
import { REST, SIP } from '../../shared/rules.ts';
import { unique } from '../duty.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';
import type { WorkStep } from './work-step.ts';

/** Less than this counts as nothing. */
const NOTHING = 1e-5;
/** Share of the pollen that a bee collects in passing while it drinks. */
const POLLEN_WHILE_DRINKING = 0.35;
/** Flowers of a species this close together count as one site for the dance, in cm. */
const SITE_RADIUS = 260;

export function gatherNectar(step: WorkStep) {
  const { game, ent, target, dt } = step;
  const { flora, world } = game;
  const wanted = Math.min(0.55 * dt * ent.skill('forager'), (1 - ent.nectar - ent.water) * CROP * ent.cap);
  const amount = flora.sip(target, wanted);
  ent.nectar += amount / (CROP * ent.cap);
  ent.energy = Math.min(100, ent.energy + amount * 9);
  collectPollen(game, ent, target, dt * POLLEN_WHILE_DRINKING);
  game.gain(ent, 'forager', amount * 1.2);
  if (amount > 0) {
    visitFlower(game, ent, target);
    rememberSite(game, ent, target, amount);
    game.count(ent, 'sip', amount);
    game.events.did(ent, 'sip', world.flowers[target]!.zone, amount);
  }
  ent.prog = flora.nectar[target]!;
  if (amount <= NOTHING) step.reselect();
}

/** The site grows as long as the bee stays with the same species in the same area. */
function rememberSite({ world }: Game, ent: Ent, flowerId: number, amount: number) {
  const { x, z, sp } = world.flowers[flowerId]!;
  const { site } = ent;
  const isSameSite = site && site.sp === sp && Math.hypot(site.x - x, site.z - z) < SITE_RADIUS;
  ent.site = { x, z, sp, q: (isSameSite ? site.q : 0) + amount };
}

export function gatherPollen(step: WorkStep) {
  const { game, ent, target, dt } = step;
  collectPollen(game, ent, target, dt);
  const left = game.flora.pollen[target]!;
  ent.prog = left;
  if (left < 0.03 || ent.pollen >= 1) step.reselect();
}

/** Pollen clings to the hair and is combed into the baskets, which show the colour of the species that filled them. */
function collectPollen(game: Game, ent: Ent, flowerId: number, seconds: number) {
  if (ent.pollen >= 1 || ent.resin > 0) return;
  const species = game.world.flowers[flowerId]!.sp;
  const wanted = Math.min(0.6 * seconds * ent.skill('forager'), (1 - ent.pollen) * BASKET);
  const amount = game.flora.gather(flowerId, wanted);
  if (amount <= 0) return;
  visitFlower(game, ent, flowerId);
  if (ent.pollen < 0.06) ent.pollenSp = species;
  ent.pollen += amount / BASKET;
  ent.dust = Math.min(1, ent.dust + amount * 0.4);
  game.gain(ent, 'forager', amount * 1.2);
  game.count(ent, 'gather', amount);
}

/** Counts a new flower for pollination and its species for tasting. */
function visitFlower(game: Game, ent: Ent, flowerId: number) {
  if (ent.lastFlower === flowerId) return;
  ent.lastFlower = flowerId;
  const { zone, sp } = game.world.flowers[flowerId]!;
  game.count(ent, 'flowers', 1);
  if (ent.duty?.k === 'field' && zone === ent.duty.zone) unique(game, ent, 'field', flowerId);
  unique(game, ent, 'taste', sp);
}

/** Water for the hive, which also refreshes the bee. */
export function drinkWater(step: WorkStep) {
  const { ent, dt } = step;
  ent.water = Math.min(1 - ent.nectar, ent.water + dt * 0.24);
  ent.heat -= dt * 0.35;
  if (ent.energy < SIP) ent.energy = Math.min(SIP, ent.energy + dt * 2.6);
  ent.prog = Math.max(ent.water, ent.energy < SIP ? ent.energy / SIP : 0);
  if (ent.water + ent.nectar >= 0.995 && ent.energy >= REST) step.reselect();
}

export function gatherResin(step: WorkStep) {
  const { game, ent, dt } = step;
  ent.resin = Math.min(1, ent.resin + dt * 0.14 * ent.skill('forager'));
  ent.prog = ent.resin;
  game.gain(ent, 'forager', dt * 0.12);
  if (ent.resin >= 1) step.reselect();
}

export function gatherDew(step: WorkStep) {
  const { game, ent, dt } = step;
  const amount = Math.min(dt * 0.15 * ent.skill('forager'), 1 - ent.nectar - ent.water);
  ent.nectar += amount;
  ent.energy = Math.min(100, ent.energy + amount * 40);
  game.gain(ent, 'forager', amount * 8);
  game.count(ent, 'dew', amount);
  ent.prog = ent.nectar;
  if (amount <= NOTHING) step.reselect();
}
