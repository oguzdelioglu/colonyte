// Work with another bee.
import { Act, Mode } from '../../shared/actions.ts';
import { WORK } from '../../shared/rules.ts';
import { unique } from '../duty.ts';
import type { Ent } from '../ent.ts';
import type { WorkStep } from './work-step.ts';

/** Squared distance within which work that has begun goes on, in cm. */
const REACH_SQUARED = 36;
/** Energy that a hungry bee gets per portion. */
const ENERGY_PER_PORTION = 11;

const isInReach = (ent: Ent, other: Ent) => other.dist2(ent.body) <= REACH_SQUARED;

/** The bee this work is about, if it is on its feet and still near. */
function findPartner({ game, ent, target }: WorkStep): Ent | null {
  const partner = game.byId.get(target);
  return partner?.up && isInReach(ent, partner) ? partner : null;
}

export function groomBee(step: WorkStep) {
  const { game, ent } = step;
  const partner = findPartner(step);
  if (!partner) {
    step.reselect();
    return;
  }
  if (partner.bot) partner.bot.pause(0.8, ent);
  const factor = step.advanceUnit(WORK.groom, 'cleaner');
  if (!factor) return;
  partner.dust = 0;
  partner.wet *= 0.3;
  partner.hp = Math.min(100, partner.hp + 14);
  partner.client?.event({ t: 'groomed', by: ent.name });
  game.gain(ent, 'cleaner', 1.6 * factor);
  unique(game, ent, 'groom', partner.id);
  step.reselect();
}

/** Gives nectar from the crop. A bot does it continuously, a player in units. */
export function giveFood(step: WorkStep) {
  const { game, ent } = step;
  const partner = findPartner(step);
  if (!partner) {
    step.reselect();
    return;
  }
  if (partner.bot) partner.bot.pause(0.8, ent);
  let seconds = step.dt;
  let factor = 1;
  if (!ent.bot) {
    factor = step.advanceUnit(WORK.give, 'nurse');
    if (!factor) return;
    seconds = step.isWellTimed ? 1.1 : 0.75;
  }
  const amount = Math.min(ent.nectar, seconds * 0.11);
  ent.nectar -= amount;
  partner.energy = Math.min(100, partner.energy + amount * 150);
  partner.hp = Math.min(100, partner.hp + seconds * 4);
  game.gain(ent, 'nurse', seconds * 0.8 * factor);
  game.count(ent, 'give', amount);
  partner.fedBy(ent, seconds);
  if (ent.bot) ent.prog = partner.energy / 100;
  // the duty can go on with a bot that has had enough
  const isPartOfDuty = !!partner.bot && ent.duty?.k === 'give';
  if ((partner.energy > 97 && !isPartOfDuty) || ent.nectar <= 0.02) step.reselect();
}

/** Asks for food. A bot passes on some from the stores, a player gets a notice. */
export function askForFood(step: WorkStep) {
  const { game, ent, dt } = step;
  const partner = findPartner(step);
  if (!partner) {
    step.reselect();
    return;
  }
  if (partner.bot) {
    partner.bot.pause(1.2, ent);
    partner.setAct(Act.feed);
    if (step.completesPortion(dt * 1.9)) {
      const areStoresEmpty = game.colony.eat(1) < 1;
      if (areStoresEmpty) {
        step.reselect();
        return;
      }
      ent.energy = Math.min(100, ent.energy + ENERGY_PER_PORTION);
      ent.hp = Math.min(100, ent.hp + 2);
      game.count(ent, 'ask', 1);
    }
  } else partner.client?.notify('ask', ent);
  ent.prog = ent.energy / 100;
  if (ent.energy >= 97) step.reselect();
}

export function rescueBee(step: WorkStep) {
  const { game, ent, target } = step;
  const wounded = game.byId.get(target);
  if (!wounded || wounded.body.mode !== Mode.down) {
    step.reselect();
    return;
  }
  const seconds = ent.has('healer') ? WORK.rescue / 2 : WORK.rescue;
  if (!step.advanceUnit(seconds, 'nurse')) return;
  game.revive(wounded, ent);
  step.reselect();
}

export function feedQueen(step: WorkStep) {
  const { game, ent, target } = step;
  const queen = game.byId.get(target);
  if (!queen || !isInReach(ent, queen)) {
    step.reselect();
    return;
  }
  queen.bot?.pause(1.2, ent);
  let seconds = step.dt;
  let factor = 1;
  if (!ent.bot) {
    factor = step.advanceUnit(WORK.queen, 'nurse');
    if (!factor) return;
    seconds = step.isWellTimed ? 0.8 : 0.5;
  }
  const amount = Math.min(ent.jelly, seconds * 0.16);
  ent.jelly -= amount;
  queen.energy = Math.min(100, queen.energy + amount * 90);
  game.gain(ent, 'nurse', amount * 9 * factor);
  game.count(ent, 'queen', amount);
  if (ent.bot) ent.prog = queen.energy / 100;
  if ((queen.energy > 98 && ent.duty?.k !== 'queen') || ent.jelly < 0.02) step.reselect();
}
