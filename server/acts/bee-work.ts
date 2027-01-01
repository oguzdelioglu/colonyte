// Work with another bee.
import { Act, Mode } from '../../shared/actions.ts';
import { BOND_GIFTS } from '../../shared/bond.ts';
import { WORK } from '../../shared/rules.ts';
import { unique } from '../duty.ts';
import type { Entity } from '../entity.ts';
import type { WorkStep } from './work-step.ts';

/** Squared distance within which work that has begun goes on, in cm. */
const REACH_SQUARED = 36;
/** Energy that a hungry bee gets per portion. */
const ENERGY_PER_PORTION = 11;
/** In a frosty night one more bee that heats is worth so many seconds of shivering. */
const WARM_BEE = 6;

const isInReach = (entity: Entity, other: Entity) => other.distanceSquaredTo(entity.body) <= REACH_SQUARED;

/** The bee this work is about, if it is on its feet and still near. */
function findPartner({ game, entity, target }: WorkStep): Entity | null {
  const partner = game.byId.get(target);
  return partner?.isOnFeet && isInReach(entity, partner) ? partner : null;
}

export function groomBee(step: WorkStep) {
  const { game, entity } = step;
  const partner = findPartner(step);
  if (!partner) {
    step.reselect();
    return;
  }
  if (partner.bot) partner.bot.pause(0.8, entity);
  const factor = step.advanceUnit(WORK.groom, 'cleaner');
  if (!factor) return;
  partner.dust = 0;
  partner.wet *= 0.3;
  partner.hp = Math.min(100, partner.hp + 14);
  partner.client?.event({ t: 'groomed', by: entity.name });
  game.gain(entity, 'cleaner', 1.6 * factor);
  unique(game, entity, 'groom', partner.id);
  step.reselect();
}

/** Warms a numb bee with the flight muscles until it moves again. */
export function thawBee(step: WorkStep) {
  const { game, entity } = step;
  const partner = findPartner(step);
  if (!partner?.bot?.isNumb) {
    step.reselect();
    return;
  }
  const factor = step.advanceUnit(WORK.thaw, 'nurse');
  if (!factor) return;
  partner.bot.comeRound();
  game.gain(entity, 'nurse', 2.2 * factor);
  game.count(entity, 'thaw', 1);
  game.events.contribute(entity, 'warm', 0, WARM_BEE);
  step.reselect();
}

/** Gives nectar from the crop. A bot does it continuously, a player in units. */
export function giveFood(step: WorkStep) {
  const { game, entity } = step;
  const partner = findPartner(step);
  if (!partner) {
    step.reselect();
    return;
  }
  if (partner.bot) partner.bot.pause(0.8, entity);
  let seconds = step.dt;
  let factor = 1;
  if (!entity.bot) {
    factor = step.advanceUnit(WORK.give, 'nurse');
    if (!factor) return;
    seconds = step.isWellTimed ? 1.1 : 0.75;
  }
  const amount = Math.min(entity.nectar, seconds * 0.11);
  entity.nectar -= amount;
  const isForStorage = partner.id === entity.duty?.mate;
  // in a task for two the other one does not eat it
  if (isForStorage) fillCrop(partner, amount * entity.cropFactor);
  partner.energy = Math.min(100, partner.energy + amount * 150);
  partner.hp = Math.min(100, partner.hp + seconds * 4);
  game.gain(entity, 'nurse', seconds * 0.8 * factor);
  game.count(entity, 'give', amount);
  partner.fedBy(entity, seconds);
  if (entity.bot) entity.workProgress = partner.energy / 100;
  // the duty can go on with a bot that has had enough
  const isPartOfDuty = isForStorage || (!!partner.bot && entity.duty?.k === 'give');
  if ((partner.energy > 97 && !isPartOfDuty) || entity.nectar <= 0.02) step.reselect();
}

/** `amount`: share of a crop of the usual size. What does not fit any more is swallowed. */
function fillCrop(bee: Entity, amount: number) {
  bee.nectar = Math.min(1 - bee.water, bee.nectar + amount / bee.cropFactor);
}

/** Asks for food. A bot passes on some from the stores, a player gets a notice. */
export function askForFood(step: WorkStep) {
  const { game, entity, dt } = step;
  const partner = findPartner(step);
  if (!partner) {
    step.reselect();
    return;
  }
  if (partner.bot) {
    partner.bot.pause(1.2, entity);
    partner.setAct(Act.feed);
    if (step.completesPortion(dt * 1.9)) {
      const areStoresEmpty = game.colony.eat(1) < 1;
      if (areStoresEmpty) {
        step.reselect();
        return;
      }
      entity.energy = Math.min(100, entity.energy + ENERGY_PER_PORTION);
      entity.hp = Math.min(100, entity.hp + 2);
      game.count(entity, 'ask', 1);
    }
  } else partner.client?.notify('ask', entity);
  entity.workProgress = entity.energy / 100;
  if (entity.energy >= 97) step.reselect();
}

export function rescueBee(step: WorkStep) {
  const { game, entity, target } = step;
  const wounded = game.byId.get(target);
  if (!wounded || wounded.body.mode !== Mode.down) {
    step.reselect();
    return;
  }
  const isSkilled = entity.has('healer');
  const isClose = game.bonds.gives('care', entity, wounded);
  const seconds = WORK.rescue / (isSkilled ? 2 : 1) / (isClose ? BOND_GIFTS.care.rescue : 1);
  if (!step.advanceUnit(seconds, 'nurse')) return;
  game.revive(wounded, entity);
  step.reselect();
}

export function feedQueen(step: WorkStep) {
  const { game, entity, target } = step;
  const queen = game.byId.get(target);
  if (!queen || !isInReach(entity, queen)) {
    step.reselect();
    return;
  }
  queen.bot?.pause(1.2, entity);
  let seconds = step.dt;
  let factor = 1;
  if (!entity.bot) {
    factor = step.advanceUnit(WORK.queen, 'nurse');
    if (!factor) return;
    seconds = step.isWellTimed ? 0.8 : 0.5;
  }
  const amount = Math.min(entity.jelly, seconds * 0.16);
  entity.jelly -= amount;
  queen.energy = Math.min(100, queen.energy + amount * 90);
  game.gain(entity, 'nurse', amount * 9 * factor);
  game.count(entity, 'queen', amount);
  if (entity.bot) entity.workProgress = queen.energy / 100;
  if ((queen.energy > 98 && entity.duty?.k !== 'queen') || entity.jelly < 0.02) step.reselect();
}
