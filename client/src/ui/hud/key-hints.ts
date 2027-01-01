// The small list of keys that are useful at the moment. Players with touch controls see the buttons instead.
import { Hint, Mode } from '../../../../shared/actions.ts';
import { HEAT, Kind } from '../../../../shared/constants.ts';
import { Flag, type SelfState } from '../../../../shared/protocol.ts';
import { NO_LESSON, t } from '../../i18n/index.ts';
import { createElement, keycap, usesTouch } from '../dom.ts';
import { hasFlag } from '../player-state.ts';
import type { HudContext } from './context.ts';

const ENEMY_DISTANCE = 26;
const WOUNDED_DISTANCE = 4.5;
/** The lessons that teach a bee and a hornet to take off. */
const TAKE_OFF_LESSON = 1;
const HORNET_TAKE_OFF_LESSON = 20;
/** The lesson with the flight through the rings. */
const RINGS_LESSON = 2;

/** Name of a key cap and what the key does. */
type KeyHint = [key: string, label: string];

const canAct = (self: SelfState) => self.hp > 0 && self.mode !== Mode.held;
const canTakeOff = (self: SelfState) => self.mode === Mode.walk && hasFlag(self, Flag.canFly);

export class KeyHints {
  readonly root = createElement('div', 'chips');
  private readonly context: HudContext;
  /** Describes the hints on the screen, to draw them only after a change. */
  private shown = '';

  constructor(context: HudContext) {
    this.context = context;
  }

  /** Draws the hints anew in the next update. */
  reset() {
    this.shown = '';
  }

  /** Whether the lesson is the first flight. */
  get isFirstFlight(): boolean {
    return this.lesson === TAKE_OFF_LESSON || this.lesson === HORNET_TAKE_OFF_LESSON;
  }

  /** Whether the lesson is a flight without a landing. */
  get isFlightLesson(): boolean {
    return this.isFirstFlight || this.lesson === RINGS_LESSON;
  }

  /** Whether the lesson is to take off, and the player can. */
  shouldTakeOff(self: SelfState): boolean {
    return this.isFirstFlight && canAct(self) && canTakeOff(self);
  }

  /** `hasPrompt`: the work key has something to do. `isWayOn`: the prompt shows the key to take off already. */
  update(self: SelfState, isInside: boolean, hasPrompt: boolean, isWayOn: boolean) {
    if (usesTouch()) return;
    const all = canAct(self) ? this.collect(self, isInside, hasPrompt) : [];
    const hints = isWayOn ? all.filter(([key]) => key !== 'up') : all;
    const description = hints.map((hint) => hint.join()).join('|') + isInside;
    if (description === this.shown) return;
    this.shown = description;
    this.root.replaceChildren(
      ...hints.map(([key, label]) => {
        const element = createElement('div', 'sh');
        element.innerHTML = keycap(key);
        element.append(label);
        return element;
      }),
    );
  }

  private get lesson(): number {
    return this.context.game.guide.duty?.step ?? NO_LESSON;
  }

  private collect(self: SelfState, isInside: boolean, hasPrompt: boolean): KeyHint[] {
    if (self.mode === Mode.grapple) return [];
    if (self.mode === Mode.cling) {
      return [
        ['warm', t('actions.shiverBall')],
        ['up', t('actions.letGo')],
      ];
    }
    const isBee = self.kind === Kind.bee;
    const hints: KeyHint[] = [];
    if (self.mode === Mode.dance) hints.push(['dance', t('actions.stop')]);
    else if (hasFlag(self, Flag.danceReady)) hints.push(['dance', t('actions.dance')]);
    if (isBee) this.addForBee(hints, self);
    else this.addForHornet(hints, self);
    const shouldWarmUp = self.heat < HEAT.takeoff || this.context.game.guide.duty?.k === 'warm';
    if (shouldWarmUp && self.mode === Mode.walk) hints.push(['warm', t('actions.warm')]);
    // In the lesson the large prompt already shows this key.
    const isTakeOffUseful = !this.isFirstFlight && (!hasPrompt || self.hint === Hint.rest || !isBee || !isInside);
    if (canTakeOff(self) && isTakeOffUseful) hints.push(['up', t('actions.takeOff')]);
    return hints;
  }

  private addForBee(hints: KeyHint[], self: SelfState) {
    const { foe } = this.context.game.assist;
    const isNear = !!foe && foe.distance < ENEMY_DISTANCE;
    if (isNear) hints.push(['attack', t('actions.attack')]);
    if (isNear && foe.kind === 'hornet') hints.push(['guard', t('actions.cling')]);
    if (isNear && foe.kind === 'robber') hints.push(['guard', t('actions.clasp')]);
    if (isNear && !foe.isHarmless && hasFlag(self, Flag.dash)) hints.push(['dash', t('controls.dash')]);
    if (hasFlag(self, Flag.holding)) hints.push(['guard', t('actions.drop')]);
    else if (!isNear && this.isWoundedNear(self)) hints.push(['guard', t('actions.carry')]);
  }

  private addForHornet(hints: KeyHint[], self: SelfState) {
    const { foe } = this.context.game.assist;
    if (hasFlag(self, Flag.holding)) {
      hints.push(['guard', t('actions.drop')]);
      return;
    }
    if (self.clingers > 0) {
      hints.push(['dash', t('actions.shakeOff')], ['attack', t('actions.bite')]);
      return;
    }
    if (hasFlag(self, Flag.prey)) return;
    if (foe && foe.distance < ENEMY_DISTANCE)
      hints.push(['guard', t('actions.grabHold')], ['attack', t('actions.bite')]);
    else if (this.isWoundedNear(self)) hints.push(['guard', t('actions.grab')]);
  }

  private isWoundedNear(self: SelfState): boolean {
    const { game } = this.context;
    for (const id of game.net.remotes.keys()) {
      const bee = game.seen(id);
      if (!bee || bee.mode !== Mode.down) continue;
      if (Math.hypot(bee.x - self.x, bee.y - self.y, bee.z - self.z) < WOUNDED_DISTANCE) return true;
    }
    return false;
  }
}
