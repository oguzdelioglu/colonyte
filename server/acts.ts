// The use key does what fits the place: the server chooses the most sensible work in front of the bee and advances it
// while the key is held. Work in the hive is done on real cells.

import { Act, Hint, Mode } from '../shared/actions.ts';
import { Button } from '../shared/constants.ts';
import { HATCH } from '../shared/hatching.ts';
import { BRIGHT_ZONE, REST } from '../shared/rules.ts';
import { Surface } from '../shared/world.ts';
import {
  askForFood,
  checkVisitor,
  fanWings,
  feedQueen,
  giveFood,
  groomBee,
  rescueBee,
  thawBee,
  unloadForager,
  warmFriend,
} from './acts/bee-work.ts';
import { reachOut } from './acts/catching.ts';
import { evaluateCell } from './acts/cell-value.ts';
import { isAtWater, offerWork } from './acts/choice.ts';
import { isCellInReach } from './acts/comb-choice.ts';
import {
  applyPropolis,
  buildCell,
  cleanCell,
  coolHive,
  drawHoney,
  eatHoney,
  eatPollen,
  feedHeir,
  feedLarva,
  repairCell,
  ripenHoney,
  shovelSnow,
  storeNectar,
  storePollen,
  takeTrash,
  uncapCell,
} from './acts/comb-work.ts';
import { drinkWater, gatherDew, gatherNectar, gatherPollen, gatherResin } from './acts/gathering.ts';
import { HINT_ACT, isFlowerWork, isUnloading, setHint } from './acts/hints.ts';
import { drinkSap, drinkSecretion, feedNest, lootHoney } from './acts/hornet-work.ts';
import { emerge, rest } from './acts/self-care.ts';
import { Grade, reportGrade, WorkStep } from './acts/work-step.ts';
import type { Entity } from './entity.ts';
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
  [Hint.repair]: repairCell,
  [Hint.royal]: feedHeir,
  [Hint.uncap]: uncapCell,
  [Hint.snow]: shovelSnow,
  [Hint.thaw]: thawBee,
  [Hint.draw]: drawHoney,
  [Hint.warm]: warmFriend,
  [Hint.fan]: fanWings,
  [Hint.unload]: unloadForager,
  [Hint.sniff]: checkVisitor,
  [Hint.grab]: reachOut,
  [Hint.cut]: reachOut,
};

/** All other work needs solid ground. */
const WORK_IN_THE_AIR: ReadonlySet<number> = new Set([Hint.rescue, Hint.cut]);

/** An exhausted player is offered only food until the energy has recovered. */
const EXHAUSTED_ENERGY = 14;
const RECOVERED_ENERGY = 30;
/** A press can still change to other work within this time, in seconds. */
const RETARGET_SECONDS = 0.25;
/** Work lost by an early release is reported from this progress on. */
const MIN_REPORTED_WORK = 0.12;

export class Acts {
  game: Game;
  private step: WorkStep;

  constructor(game: Game) {
    this.game = game;
    this.step = new WorkStep(game, (entity) => this.resolve(entity));
  }

  /** Chooses the work for the place where the bee stands (every few ticks). */
  resolve(entity: Entity) {
    const previousHint = entity.hint;
    const previousTarget = entity.hintTarget;
    if (entity.energy < EXHAUSTED_ENERGY) entity.weak = !entity.bot && entity.isBee;
    else if (entity.energy >= RECOVERED_ENERGY) entity.weak = false;
    if (canGoOn(this.game, entity)) return;
    offerWork(this.game, entity);
    // rest that has begun goes on until `rest` ends it
    const restBelow = previousHint === Hint.rest ? REST : REST - 5;
    const canRest = !entity.hint && !entity.bot && entity.body.mode === Mode.walk;
    if (canRest && entity.energy < restBelow) setHint(entity, Hint.rest, 0);
    if (entity.hint !== previousHint || entity.hintTarget !== previousTarget) {
      entity.work = 0;
      entity.zoneStart = 0;
      if (!isSameWork(entity, previousHint, previousTarget)) entity.workFrom = 0;
    }
  }

  atWater(entity: Entity) {
    return isAtWater(this.game, entity);
  }

  /**
   * Advances the selected work while the use key is held. A player gets one unit of timed work per press: the ring shows a
   * bright zone, releasing inside it finishes the unit at once with a bonus, releasing early loses it, and holding on
   * finishes it slowly for less. Bots just hold the key.
   */
  run(entity: Entity, dt: number) {
    const { mode } = entity.body;
    // a bee with its shoulders out of the cell climbs on by itself
    const isClimbing = mode === Mode.cell && entity.work >= HATCH.open;
    const isHeld = isClimbing || entity.held(Button.use);
    const canWork =
      entity.hint > Hint.land && (mode === Mode.walk || mode === Mode.cell || WORK_IN_THE_AIR.has(entity.hint));
    const isWellTimed = !isHeld && canWork && isInBrightZone(entity);
    entity.pace = 0;
    if (!isHeld) {
      entity.mustRelease = false;
      entity.currentPress = null;
    } else if (!entity.bot && canWork) followPress(entity, dt);

    if (!canWork || entity.mustRelease || (!isHeld && !isWellTimed)) {
      pauseWork(entity, canWork, isHeld);
      return;
    }
    if (isHeld) {
      const act = HINT_ACT[entity.hint] ?? Act.clean;
      entity.setAct(act);
      entity.busy = act;
    }
    this.step.set(entity, dt, isWellTimed);
    WORK_BY_HINT[entity.hint]?.(this.step);
  }
}

/** One ring for a flower with nectar and pollen, and one for unloading both, in however many cells. */
const isSameWork = ({ hint, hintTarget }: Entity, previousHint: number, previousTarget: number) =>
  isFlowerWork(hint)
    ? isFlowerWork(previousHint) && hintTarget === previousTarget
    : isUnloading(hint) && isUnloading(previousHint);

/** Whether a player can go on with the work of the current press. Another bee that walks by does not interrupt it then. */
function canGoOn(game: Game, entity: Entity): boolean {
  const { currentPress, hint, hintTarget, body } = entity;
  if (!currentPress || entity.bot || entity.mustRelease || body.mode !== Mode.walk) return false;
  if (currentPress[0] !== hint || currentPress[1] !== hintTarget) return false;
  if (hint === Hint.rest) return entity.energy < REST;
  return body.tag === Surface.comb && isCellInReach(game, entity, hintTarget) && isWorkOfCell(game, entity, hint);
}

const isWorkOfCell = (game: Game, entity: Entity, hint: number) =>
  evaluateCell(game, entity, entity.hintTarget).hint === hint;

/** Whether the ring is inside the bright zone. Both edges are forgiving. */
function isInBrightZone(entity: Entity): boolean {
  return (
    entity.zoneStart > 0 &&
    entity.work >= entity.zoneStart - BRIGHT_ZONE.grace &&
    entity.work <= entity.zoneStart + entity.zoneWidth + BRIGHT_ZONE.grace
  );
}

/** Whether the work is still that of the press. With one press a bee empties a flower, and unloads all that it carries. */
function isSamePress({ hint, hintTarget }: Entity, pressedHint: number, pressedTarget: number): boolean {
  if (isFlowerWork(pressedHint)) return isFlowerWork(hint) && hintTarget === pressedTarget;
  return hint === pressedHint || (isUnloading(pressedHint) && isUnloading(hint));
}

/**
 * One press belongs to one piece of work. When the work changes, the key has to be released first. Only an exhausted bee
 * goes on to rest with the same press: it may already be holding the key when a neighbour walks away.
 */
function followPress(entity: Entity, dt: number) {
  const { currentPress } = entity;
  if (!currentPress) {
    entity.currentPress = [entity.hint, entity.hintTarget, 0];
    return;
  }
  const [hint, target, seconds] = currentPress;
  if (entity.weak && entity.hint === Hint.rest && hint !== Hint.rest) {
    entity.mustRelease = false;
    entity.currentPress = [Hint.rest, entity.hintTarget, 0];
    return;
  }
  if (isSamePress(entity, hint, target)) currentPress[2] += dt;
  else if (seconds < RETARGET_SECONDS) entity.currentPress = [entity.hint, entity.hintTarget, 0];
  else entity.mustRelease = true;
}

/** Nothing is advanced in this step: ends the animation and settles work that was released too early. */
function pauseWork(entity: Entity, canWork: boolean, isHeld: boolean) {
  const { mode } = entity.body;
  if (entity.busy) {
    if (entity.act === entity.busy) entity.setAct(Act.none);
    entity.busy = 0;
  }
  // released after the bright zone: the work waits and can be continued
  const isWaiting = !isHeld && canWork && entity.zoneStart > 0 && entity.work > entity.zoneStart;
  if (!isHeld && entity.zoneStart > 0 && !isWaiting) {
    if (entity.work > MIN_REPORTED_WORK) reportGrade(entity, Grade.tooEarly);
    entity.zoneStart = 0;
  }
  if (mode === Mode.cell || isWaiting) {
    entity.workProgress = entity.work;
    return;
  }
  entity.work = 0;
  // continuous work that has begun: the ring goes on showing how much of it is done
  if (canWork && entity.workFrom > 0) return;
  entity.workProgress = mode === Mode.held ? Math.min(1, entity.struggle) : 0;
}
