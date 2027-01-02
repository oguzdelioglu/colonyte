// Tips for the situation the player is in. Some appear only once per player, others may come back after a while.
import { Mode } from '../../../../shared/actions.ts';
import { HEAT, Kind } from '../../../../shared/constants.ts';
import { Flag, type SelfState } from '../../../../shared/protocol.ts';
import { type MessageKey, NO_LESSON, t } from '../../i18n/index.ts';
import { createElement, rich, setMarkup, usesPhone, usesTouch } from '../dom.ts';
import { hasFlag } from '../player-state.ts';
import { load, save, settings } from '../store.ts';
import { isInContest } from './contest.ts';
import type { HudContext } from './context.ts';

const SAVED_AS = 'tips';
const DEFAULT_SECONDS = 6.5;
const PAUSE_SECONDS = 5;
const REPEAT_SECONDS = 240;
const FIRST_TIP_AFTER_SECONDS = 3;
/** The first tip of a new game. */
const NEW_GAME_PAUSE_SECONDS = 2;
const LAST_LESSON = 7;
/** The lessons in which a bee and a hornet leave home for the first time. */
const FLIGHT_LESSON = 1;
const HORNET_FLIGHT_LESSON = 20;
const LANDING_LESSON = 3;
const FIRST_WALKING_LESSON = 6;
const WINTER = 3;
/** Darkness from which it counts as night, 0..1. */
const NIGHT = 0.62;
const LOW_ENERGY = 28;
/** Body temperature in °C. */
const HOT = 41.5;
/** Without progress for so many seconds the player learns how to skip a task. */
const STUCK_SECONDS = 95;
const OLD_AGE_DAYS = 38;
/** A friend this near can be warmed (cm). */
const FRIEND_RANGE = 60;
/** Snow in the entrance that is worth a word, 0..1. */
const MUCH_SNOW = 0.5;

export class Tips {
  readonly root = createElement('div', 'tip sh');
  private readonly context: HudContext;
  /** Names of tips and enemies that the player has seen already. */
  private seen = new Set<string>();
  private readonly shownAt = new Map<string, number>();
  /** The tour of the screen explains enough at once. */
  isOnTour = false;
  private secondsLeft = 0;
  private nextAt = FIRST_TIP_AFTER_SECONDS;

  constructor(context: HudContext) {
    this.context = context;
  }

  /** A new life begins, maybe that of another player. */
  reset() {
    this.seen = new Set(load(SAVED_AS).split(',').filter(Boolean));
    this.nextAt = this.context.time + NEW_GAME_PAUSE_SECONDS;
  }

  hide() {
    this.root.classList.add('bye');
  }

  hasSeen(key: MessageKey): boolean {
    return this.seen.has(key);
  }

  remember(key: MessageKey) {
    this.seen.add(key);
    save(SAVED_AS, [...this.seen].join(','));
  }

  show(key: MessageKey) {
    this.open(key, DEFAULT_SECONDS);
  }

  /** Shows a tip that the player has not seen before. */
  showOnce(key: MessageKey, seconds = DEFAULT_SECONDS) {
    if (!this.seen.has(key) && this.open(key, seconds)) this.remember(key);
  }

  /** Shows a tip if there is room for one now. A phone has room for one piece of news at a time. */
  private open(key: MessageKey, seconds: number): boolean {
    const { time, fest, toasts, game } = this.context;
    if (!settings.tips || this.isOnTour || this.secondsLeft > 0 || time < this.nextAt) return false;
    // the same things are told there, and with what happens next
    if (game.flight.notice || isInContest(game.guide.duty)) return false;
    if (usesPhone() && (fest.busy || !toasts.isEmpty)) return false;
    if (time - (this.shownAt.get(key) ?? -999) < REPEAT_SECONDS) return false;
    this.shownAt.set(key, time);
    this.secondsLeft = seconds;
    this.nextAt = time + seconds + PAUSE_SECONDS;
    setMarkup(this.root, rich(t(key)));
    this.root.classList.remove('bye');
    return true;
  }

  /** Runs in every frame. `isBusy`: the player has other worries and the tip goes away. */
  updateTime(dt: number, isBusy: boolean) {
    if (this.secondsLeft <= 0) return;
    this.secondsLeft -= dt;
    if (this.secondsLeft <= 0 || isBusy) {
      this.secondsLeft = 0;
      this.hide();
    }
  }

  /** Looks for a tip that fits the situation. The first one that fits wins. */
  update(self: SelfState, isInside: boolean) {
    if (self.mode === Mode.cell || self.hp <= 0 || self.mode === Mode.held || self.mode === Mode.grapple) return;
    this.updateForBody(self, isInside);
    if (self.kind === Kind.bee) this.updateForBee(self, isInside);
    else this.updateForHornet(self, isInside);
  }

  private get lesson(): number {
    return this.context.game.guide.duty?.step ?? NO_LESSON;
  }

  private updateForBody(self: SelfState, isInside: boolean) {
    const isBee = self.kind === Kind.bee;
    const isWalking = self.mode === Mode.walk;
    if (self.heat < HEAT.takeoff && isWalking) {
      const isWinter = this.context.game.scene.calendar.season >= WINTER;
      this.show(isBee && isWinter && isInside ? 'tips.winter' : 'tips.cold');
    }
    if (isWalking && this.isFriendCold(self)) this.showOnce('tips.coldFriend', 8);
    if (this.hasCompany) this.showOnce(usesTouch() ? 'tips.togetherTouch' : 'tips.together', 9);
    if (self.heat > HOT && !self.clingers && self.mode !== Mode.cling) this.show('tips.hot');
    if (self.energy < LOW_ENERGY) this.show(isBee ? 'tips.tired' : 'tips.tiredHornet');
    if (this.lesson >= LANDING_LESSON && isWalking) this.showOnce(usesTouch() ? 'controls.touchMove' : 'tips.move');
    if (self.mode === Mode.fly) this.showOnce('tips.air', 8);
  }

  private isFriendCold({ x, y, z }: SelfState): boolean {
    return this.context.game.party.mates.some(
      (mate) => mate.isCold && mate.isPlaced && Math.hypot(mate.x - x, mate.y - y, mate.z - z) < FRIEND_RANGE,
    );
  }

  /** Somebody of the party is here, and both could begin something: the first flight lies behind the player. */
  private get hasCompany(): boolean {
    const isBeginner = this.lesson <= FLIGHT_LESSON || this.lesson === HORNET_FLIGHT_LESSON;
    return !isBeginner && this.context.game.party.mates.some(({ id }) => id > 0);
  }

  private updateForHornet(self: SelfState, isInside: boolean) {
    if (hasFlag(self, Flag.holding)) this.showOnce('tips.carry', 8);
    if (!isInside) this.updateForNight('tips.nightHornet', 'tips.winterNightHornet');
  }

  /** From spring to autumn there is much to see and to do at night. In winter it is only cold. */
  private updateForNight(tip: MessageKey, tipInWinter: MessageKey) {
    const { atmosphere, calendar } = this.context.game.scene;
    if (atmosphere.night <= NIGHT) return;
    if (calendar.season >= WINTER) this.show(tipInWinter);
    else this.showOnce(tip, 9);
  }

  private updateForBee(self: SelfState, isInside: boolean) {
    const { lesson } = this;
    const { fest, game, session } = this.context;
    const isFlying = self.mode === Mode.fly;
    if (!isInside && isFlying && lesson === LANDING_LESSON) this.showOnce('tips.land');
    if (game.assist.foe && game.assist.foe.distance < 30 && isFlying && !fest.busy) this.showOnce('tips.attack', 7);
    if (isInside && self.mode === Mode.walk && lesson >= FIRST_WALKING_LESSON && game.guide.step?.cell !== undefined)
      this.showOnce('tips.walk', 7);
    if (isInside && lesson > LAST_LESSON && (session.colony?.snow ?? 0) > MUCH_SNOW) this.showOnce('tips.snow', 8);
    if (game.guide.idle > STUCK_SECONDS && self.mode !== Mode.cling)
      this.show(usesTouch() ? 'tips.skipTouch' : 'tips.skip');
    if (!isInside) this.updateForForager(self);
    if (self.age > OLD_AGE_DAYS) this.show('tips.old');
    if ((session.colony?.players ?? 0) > 1 && lesson > LAST_LESSON) this.showOnce('tips.wheel', 8);
  }

  private updateForForager(self: SelfState) {
    const { scene } = this.context.game;
    if (scene.weather.rain > 0.3 && !hasFlag(self, Flag.sheltered)) this.show('tips.rain');
    this.updateForNight('tips.night', 'tips.winterNight');
    if (self.nectar > 0.95 || self.pollen > 0.97) this.show('tips.full');
    if (self.mode === Mode.fly && this.lesson > LAST_LESSON) this.showOnce('tips.vision', 8);
  }
}
