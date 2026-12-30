// The use key does what fits the place: the server chooses the most sensible work in front of the bee and advances it
// while the key is held. Work in the hive is done on real cells.

import { Act, Hint, Mode } from '../shared/actions.ts';
import { Btn } from '../shared/constants.ts';
import { REST, ZONE } from '../shared/rules.ts';
import { askForFood, feedQueen, giveFood, groomBee, rescueBee } from './acts/bee-work.ts';
import { isAtWater, offerWork } from './acts/choice.ts';
import {
  applyPropolis,
  buildCell,
  cleanCell,
  coolHive,
  eatHoney,
  eatPollen,
  feedLarva,
  ripenHoney,
  storeNectar,
  storePollen,
  takeTrash,
} from './acts/comb-work.ts';
import { drinkWater, gatherDew, gatherNectar, gatherPollen, gatherResin } from './acts/gathering.ts';
import { HINT_ACT, isFlowerWork, setHint } from './acts/hints.ts';
import { drinkSap, drinkSecretion, feedNest, lootHoney } from './acts/hornet-work.ts';
import { emerge, rest } from './acts/self-care.ts';
import { Grade, reportGrade, WorkStep } from './acts/work-step.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';

export { BASKET_LV, CROP_LV, HINT_ACT } from './acts/hints.ts';

/** What the bee does for each kind of work. */
const WORK_BY_HINT: Record<number, (step: WorkStep) => void> = {
  [Hint.nectar]: gatherNectar,
  [Hint.pollen]: gatherPollen,
  [Hint.water]: drinkWater,
  [Hint.resin]: gatherResin,
  [Hint.dew]: gatherDew,
  [Hint.clean]: cleanCell,
  [Hint.take]: takeTrash,
  [Hint.feedLarva]: feedLarva,
  [Hint.build]: buildCell,
  [Hint.storeNectar]: storeNectar,
  [Hint.storePollen]: storePollen,
  [Hint.eat]: eatHoney,
  [Hint.eatPollen]: eatPollen,
  [Hint.ripen]: ripenHoney,
  [Hint.cool]: coolHive,
  [Hint.propolis]: applyPropolis,
  [Hint.groom]: groomBee,
  [Hint.give]: giveFood,
  [Hint.ask]: askForFood,
  [Hint.rescue]: rescueBee,
  [Hint.feedQueen]: feedQueen,
  [Hint.emerge]: emerge,
  [Hint.rest]: rest,
  [Hint.loot]: lootHoney,
  [Hint.feedNest]: feedNest,
  [Hint.secretion]: drinkSecretion,
  [Hint.drinkSap]: drinkSap,
};

/** An exhausted player is offered only food until the energy has recovered. */
const EXHAUSTED_ENERGY = 14;
const RECOVERED_ENERGY = 30;
/** A press can still change to other work within this time, in seconds. */
const RETARGET_SECONDS = 0.25;
/** Work lost by an early release is reported from this progress on. */
const MIN_REPORTED_WORK = 0.12;

export class Acts {
  g: Game;
  private step: WorkStep;

  constructor(game: Game) {
    this.g = game;
    this.step = new WorkStep(game, (ent) => this.resolve(ent));
  }

  /** Chooses the work for the place where the bee stands (every few ticks). */
  resolve(ent: Ent) {
    const previousHint = ent.hint;
    const previousTarget = ent.hintRef;
    if (ent.energy < EXHAUSTED_ENERGY) ent.weak = !ent.bot && ent.isBee;
    else if (ent.energy >= RECOVERED_ENERGY) ent.weak = false;
    offerWork(this.g, ent);
    // rest that has begun goes on almost to the limit
    const restBelow = previousHint === Hint.rest ? REST - 0.5 : REST - 5;
    const canRest = !ent.hint && !ent.bot && ent.body.mode === Mode.walk;
    if (canRest && ent.energy < restBelow) setHint(ent, Hint.rest, 0);
    if (ent.hint !== previousHint || ent.hintRef !== previousTarget) {
      ent.work = 0;
      ent.sweet = 0;
    }
  }

  atWater(ent: Ent) {
    return isAtWater(this.g, ent);
  }

  /**
   * Advances the selected work while the use key is held. A player gets one unit of timed work per press: the ring shows a
   * bright zone, releasing inside it finishes the unit at once with a bonus, releasing early loses it, and holding on
   * finishes it slowly for less. Bots just hold the key.
   */
  run(ent: Ent, dt: number) {
    const { mode } = ent.body;
    const isHeld = ent.held(Btn.use);
    const canWork = ent.hint > Hint.land && (mode === Mode.walk || mode === Mode.cell);
    const isWellTimed = !isHeld && canWork && isInBrightZone(ent);
    ent.pace = 0;
    if (!isHeld) {
      ent.spent = false;
      ent.doing = null;
    } else if (!ent.bot && canWork) followPress(ent, dt);

    if (!canWork || ent.spent || (!isHeld && !isWellTimed)) {
      pauseWork(ent, canWork, isHeld);
      return;
    }
    if (isHeld) {
      const act = HINT_ACT[ent.hint] ?? Act.clean;
      ent.setAct(act);
      ent.busy = act;
    }
    this.step.set(ent, dt, isWellTimed);
    WORK_BY_HINT[ent.hint]?.(this.step);
  }
}

/** Whether the ring is inside the bright zone. Both edges are forgiving. */
function isInBrightZone(ent: Ent): boolean {
  return ent.sweet > 0 && ent.work >= ent.sweet - ZONE.grace && ent.work <= ent.sweet + ent.wide + ZONE.grace;
}

/** One press belongs to one piece of work. When the work changes, the key has to be released first. */
function followPress(ent: Ent, dt: number) {
  const { doing } = ent;
  if (!doing) {
    ent.doing = [ent.hint, ent.hintRef, 0];
    return;
  }
  const [hint, target, seconds] = doing;
  const hasChanged = isFlowerWork(hint) ? ent.hintRef !== target || !isFlowerWork(ent.hint) : hint !== ent.hint;
  if (!hasChanged) doing[2] += dt;
  else if (seconds < RETARGET_SECONDS) ent.doing = [ent.hint, ent.hintRef, 0];
  else ent.spent = true;
}

/** Nothing is advanced in this step: ends the animation and settles work that was released too early. */
function pauseWork(ent: Ent, canWork: boolean, isHeld: boolean) {
  const { mode } = ent.body;
  if (ent.busy) {
    if (ent.act === ent.busy) ent.setAct(Act.none);
    ent.busy = 0;
  }
  // released after the bright zone: the work waits and can be continued
  const isWaiting = !isHeld && canWork && ent.sweet > 0 && ent.work > ent.sweet;
  if (!isHeld && ent.sweet > 0 && !isWaiting) {
    if (ent.work > MIN_REPORTED_WORK) reportGrade(ent, Grade.tooEarly);
    ent.sweet = 0;
  }
  if (mode === Mode.cell || isWaiting) {
    ent.prog = ent.work;
    return;
  }
  ent.prog = mode === Mode.held ? Math.min(1, ent.struggle) : 0;
  ent.work = 0;
}
