// Work with another bee.
import { Act, Mode } from '../../shared/actions.ts';
import { BOND_GIFTS } from '../../shared/bond.ts';
import { secondsOfBeat } from '../../shared/joint.ts';
import { WARMTH, WORK } from '../../shared/rules.ts';
import { SHIFT } from '../../shared/scenes.ts';
import { unique } from '../duty.ts';
import type { Entity } from '../entity.ts';
import type { WorkStep } from './work-step.ts';

/** Squared distance within which work that has begun goes on, in cm. */
const REACH_SQUARED = 36;
/** Energy that a hungry bee gets per portion. */
const ENERGY_PER_PORTION = 11;
/** In a frosty night one more bee that heats is worth so many seconds of shivering. */
const WARM_BEE = 6;
/** The warmth of a friend lasts a little longer than one step, in seconds. */
const TOUCH = 0.2;
/** With the winter coat a bee warms its friends so many times as fast. */
const COAT = 2;
/** One beat at the entrance cools the hive by so much, up to a limit, and is worth this experience. */
const DRAUGHT = { beat: 0.2, most: 4, xp: 1.4 } as const;

const isInReach = (entity: Entity, other: Entity) => other.distanceSquaredTo(entity.body) <= REACH_SQUARED;

/** The bee this work is about, if it is on its feet and still near. */
function findPartner({ game, entity, target }: WorkStep): Entity | null {
  const partner = game.byId.get(target);
  return partner?.isOnFeet && isInReach(entity, partner) ? partner : null;
}

/** Whether the task of a player is about this bee. To wake the numb ones together is about all of them. */
const isOfTask = ({ duty }: Entity, { id, bot }: Entity) =>
  duty?.foe?.[0] === id || (duty?.k === 'wake' && !!bot?.isNumb);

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
  // in a task for two it takes the warmth of both, see joint/wake.ts
  if (!isOfTask(entity, partner)) partner.bot.comeRound();
  game.gain(entity, 'nurse', 2.2 * factor);
  game.count(entity, 'thaw', 1);
  game.events.contribute(entity, 'warm', 0, WARM_BEE);
  step.reselect();
}

/** Two friends press against each other and shiver until the cold one is warm. Then both keep the warmth for a while. */
export function warmFriend(step: WorkStep) {
  const { game, entity } = step;
  const friend = findPartner(step);
  if (friend?.body.mode !== Mode.walk) {
    step.reselect();
    return;
  }
  friend.warmedUntil = game.time + TOUCH;
  friend.warmedBy = entity.has('warm') ? COAT : 1;
  friend.client?.notify('warms', entity);
  step.showRest(Math.max(0, WARMTH.until - friend.heat), 0);
  if (friend.heat < WARMTH.until) return;
  for (const one of [entity, friend]) one.cosyUntil = game.time + WARMTH.cosy;
  entity.client?.event({ t: 'warmed', id: friend.id, by: friend.name, gave: 1 });
  friend.client?.event({ t: 'warmed', id: entity.id, by: entity.name });
  game.bonds.countWarming(entity, friend);
  // it is over, and must not be offered as work that goes on
  entity.busy = 0;
  step.reselect();
}

/** One beat at the entrance. Only one that is released in time counts, see joint/duet.ts and scenes/breeze.ts. */
export function fanWings(step: WorkStep) {
  const { game, entity } = step;
  const factor = step.advanceUnit(secondsOfBeat(entity.duty?.n ?? 0, entity.duty?.goal), 'nurse');
  if (!factor) return;
  const { colony } = game;
  colony.cooling = Math.min(DRAUGHT.most, colony.cooling + DRAUGHT.beat);
  game.gain(entity, 'nurse', DRAUGHT.xp * factor);
  game.count(entity, step.isWellTimed ? 'beat' : 'offbeat', 1);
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
  const isPartOfDuty = isForStorage || isOfTask(entity, partner) || (!!partner.bot && entity.duty?.k === 'give');
  if ((partner.energy > 97 && !isPartOfDuty) || entity.nectar <= 0.02) step.reselect();
}

/** Takes over the nectar of a forager who has come home, see scenes/shift.ts. */
export function unloadForager(step: WorkStep) {
  const { game, entity } = step;
  const forager = findPartner(step);
  if (!forager?.bot) {
    step.reselect();
    return;
  }
  forager.bot.pause(0.8, entity);
  const factor = step.advanceUnit(WORK.unload, 'builder');
  if (!factor) return;
  fillCrop(entity, SHIFT.load);
  game.gain(entity, 'builder', 2 * factor);
  game.count(entity, 'unload', 1);
  step.reselect();
}

/** Finds out whether a visitor belongs to the hive, see scenes/inspect.ts. */
export function checkVisitor(step: WorkStep) {
  const { game, entity } = step;
  const visitor = findPartner(step);
  if (!visitor?.bot) {
    step.reselect();
    return;
  }
  visitor.bot.pause(0.5, entity);
  const factor = step.advanceUnit(WORK.sniff, 'guard');
  if (!factor) return;
  game.gain(entity, 'guard', 1.8 * factor);
  game.count(entity, 'sniff', 1);
  step.reselect();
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
