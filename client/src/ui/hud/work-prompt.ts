// Which key to press right now, and what it does. The key cap shows how: it goes down and up while the ring around it
// fills, until the player holds the real key. For timed work the bright zone of the ring is where to let go. All other
// work ends by itself: then the ring stays full for a moment with a check mark, and the prompt shows where to go on.
import { Hint, Mode } from '../../../../shared/actions.ts';
import { Button, DT, Kind } from '../../../../shared/constants.ts';
import { HATCH } from '../../../../shared/hatching.ts';
import { SWIM_S } from '../../../../shared/move/body.ts';
import { Flag, type SelfState } from '../../../../shared/protocol.ts';
import { FLOWERS, Surface } from '../../../../shared/world.ts';
import { clamp } from '../../engine/math.ts';
import { flowerName, type MessageKey, NO_LESSON, t, workLabel } from '../../i18n/index.ts';
import {
  createElement,
  escapeHtml,
  HEXAGON_PATH,
  hexSvg,
  keycap,
  setMarkup,
  setText,
  setVisible,
  svg,
  usesTouch,
} from '../dom.ts';
import { hasFlag } from '../player-state.ts';
import type { HudContext } from './context.ts';
import { endLook } from './load-looks.ts';
import type { ServerMessages } from './server-messages.ts';
import type { Tips } from './tips.ts';

/** Result of the last timed press. */
const GRADE = { early: 0, slow: 1, fine: 2 } as const;
/** After this many slow presses in a row a tip explains the timing. */
const SLOW_PRESSES_BEFORE_TIP = 3;
/** Closer than this a landing place is offered. */
const LANDING_DISTANCE = 34;

/** The demonstration lets go at this share of the bright zone. */
const DEMO_RELEASE = 0.6;
/** Slower than this, in cm per second, a bee in the hive has not found the way out yet. */
const HOVERING = 8;
const SECONDS_BEFORE_FLY_HINT = 0.8;
/** The full ring stays for so long, and only for the second time when the key already does the next work (s). */
const FINISHED_SECONDS = 0.9;
const FINISHED_SECONDS_AT_WORK = 0.35;
/** Without work for so long the bee is shown where to go on (s). */
const IDLE_SECONDS = 0.5;
/** With less energy a rest is better than to go on. */
const TIRED_ENERGY = 30;
/** What a flower has left, in levels of 15: with less it is empty, with more there is something to get. */
const LEFTOVER_LEVEL = 1;
const WORTH_LEVEL = 4;

/** What one press does at once. Everything else takes time, and the key has to be held. */
const PRESSED: ReadonlySet<number> = new Set([Hint.grab, Hint.cut]);

/** Wave of a press, cell, bright zone, demonstration and progress. */
const RING = ['w', 'a', 'z', 'd', 'p']
  .map((name) => `<path class="${name}" pathLength="1" d="${HEXAGON_PATH}"/>`)
  .join('');

/** A key that the player should press now. */
interface Call {
  /** Name of the key cap. */
  key: 'use' | 'up' | 'fwd';
  label: string;
  /** How far the work is, 0..1. */
  progress: number;
  /** The small line above the label, instead of how to press. */
  note?: string;
}

/** Work that has just ended. */
interface Finished {
  text: string;
  secondsLeft: number;
}

function gradeText(grade: number, series: number): string {
  if (grade === GRADE.fine) return `${t('actions.gradeFine')}${series > 1 ? ` ×${series}` : ''}`;
  return t(grade ? 'actions.gradeSlow' : 'actions.gradeEarly');
}

/** From here on the bee climbs out of its cell by itself. */
const isClimbingOut = ({ mode, workProgress }: SelfState) => mode === Mode.cell && workProgress >= HATCH.open;

/** Whether the hint of the server is work for the key, not a landing or something the player only looks at. */
function isWork(self: SelfState): boolean {
  const { hint, mode } = self;
  if (isClimbingOut(self)) return false;
  if (hint <= Hint.land || hint === Hint.dance) return false;
  return mode !== Mode.dance && mode !== Mode.cling;
}

export class WorkPrompt {
  root!: HTMLElement;
  /** Shows how well the last press was timed. */
  grade!: HTMLElement;
  /** Whether a landing place is near. */
  canLand = false;
  private readonly context: HudContext;
  private readonly tips: Tips;
  private ring!: HTMLElement;
  private key!: HTMLElement;
  private how!: HTMLElement;
  private label!: HTMLElement;
  private hoverSeconds = 0;
  /** Whether the ring is in the bright zone. */
  private isInZone = false;
  /** Presses in a row that were held to the end. */
  private slowPresses = 0;
  private finished: Finished | null = null;
  /** Seconds on foot without work. */
  private idleSeconds = 0;
  /** Whether the prompt tells the player to go on. */
  isWayOn = false;

  constructor(context: HudContext, tips: Tips) {
    this.context = context;
    this.tips = tips;
  }

  build() {
    this.key = createElement('b');
    this.how = createElement('small', 'how');
    this.label = createElement('span');
    this.ring = createElement('span', 'ring');
    this.ring.innerHTML = hexSvg(RING);
    this.ring.append(this.key);
    this.grade = createElement('b', 'grade sh', { role: 'status' });
    this.root = createElement('div', 'prompt', {}, this.ring, createElement('div', 'say sh', {}, this.how, this.label));
  }

  /** The server graded a timed press. `series`: well timed presses in a row. */
  showGrade(grade: number, series: number) {
    if (grade === GRADE.slow) this.slowPresses++;
    else if (grade === GRADE.fine) this.slowPresses = 0;
    if (grade === GRADE.fine) this.context.cue('fine');
    this.announce(escapeHtml(gradeText(grade, series)), `g${grade}`);
    if (this.slowPresses >= SLOW_PRESSES_BEFORE_TIP) {
      this.slowPresses = 0;
      this.tips.show('tips.timing');
    }
  }

  /** Work without a bright zone has ended by itself. */
  showEnd({ k: load, e: end, more }: ServerMessages['load']) {
    // the bee goes on with the pollen of the same flower
    if (end === 'empty' && more) return;
    const look = endLook(load, end);
    const text = t(look.text);
    this.announce(svg(look.symbol) + escapeHtml(text), look.className);
    this.context.cue(look.cue);
    if (more) return;
    this.finished = { text, secondsLeft: FINISHED_SECONDS };
  }

  /** Shows a word where the player looks. */
  private announce(markup: string, className: string) {
    setMarkup(this.grade, markup);
    this.grade.className = 'grade sh';
    // Reading the layout restarts the animation.
    void this.grade.offsetWidth;
    this.grade.className = `grade sh go ${className}`;
  }

  /**
   * Returns whether the work key has something to do.
   * isLeaving: the lesson is a flight that should not end on the next surface; shouldTakeOff: the first flight has to
   * begin.
   */
  update(self: SelfState, dt: number, isLeaving: boolean, shouldTakeOff: boolean): boolean {
    const canAct = self.hp > 0 && self.mode !== Mode.held;
    const hasWork = canAct && isWork(self);
    // On the first flights only flowers are worth a landing.
    const isWorthLanding = !isLeaving || (this.context.game.assist.spot?.id ?? -1) >= 0;
    this.canLand = canAct && !hasWork && isWorthLanding && self.mode === Mode.fly && this.isLandingNear();
    const isLost =
      canAct &&
      isLeaving &&
      hasFlag(self, Flag.inside) &&
      self.mode === Mode.fly &&
      Math.hypot(self.vx, self.vy, self.vz) < HOVERING;
    this.hoverSeconds = isLost ? this.hoverSeconds + dt : 0;
    const wayOn = canAct ? this.findWayOn(self, hasWork, dt) : null;
    const call = this.findCall(self, hasWork, shouldTakeOff, wayOn);
    const finished = this.passFinished(self, hasWork, dt);
    this.isWayOn = !!call && call === wayOn;
    setVisible(this.root, !!(finished || call));
    this.root.classList.toggle('done', !!finished);
    if (finished) this.showFinished(finished.text, wayOn);
    else if (call) this.show(self, call);
    else this.root.classList.remove('now');
    if (finished || !call) this.isInZone = false;
    return hasWork || this.canLand;
  }

  private isHeld(button: number): boolean {
    return !!(this.context.game.input.buttons & button);
  }

  private passFinished(self: SelfState, hasWork: boolean, dt: number): Finished | null {
    const { finished } = this;
    if (!finished) return null;
    finished.secondsLeft -= dt;
    const isAtWork = hasWork && this.isHeld(Button.use) && !self.mustRelease;
    const end = isAtWork ? FINISHED_SECONDS - FINISHED_SECONDS_AT_WORK : 0;
    if (finished.secondsLeft <= end || self.hp <= 0) this.finished = null;
    return this.finished;
  }

  /** What a bee or a hornet on foot does next when there is nothing more to do here. */
  private findWayOn(self: SelfState, hasWork: boolean, dt: number): Call | null {
    const canWait = self.hint === Hint.rest && self.energy >= TIRED_ENERGY && !this.isHeld(Button.use);
    const isIdle = self.mode === Mode.walk && self.swim <= 0 && (!hasWork || canWait);
    this.idleSeconds = isIdle ? this.idleSeconds + dt : 0;
    // after the end of a work it is shown at once
    if (!isIdle || (this.idleSeconds < IDLE_SECONDS && !this.finished)) return null;
    const { tag, ref } = this.context.game.predictor.body;
    if (tag === Surface.flower && ref >= 0) return this.leaveFlower(self, ref);
    const { full } = this.context.game.guide.wayOn;
    return full && { key: 'up', label: t('load.home'), note: t(endLook(full, 'full').text), progress: 0 };
  }

  /** Why the flower has nothing more for the bee, and where to go on. Null: there is something left to get. */
  private leaveFlower({ kind }: SelfState, id: number): Call | null {
    const { guide } = this.context.game;
    const { finder, step } = guide;
    const { nectar, pollen } = finder.levelsOf(id);
    const isBee = kind !== Kind.hornet;
    const hasRoom = { nectar: !isBee || finder.hasRoomForNectar, pollen: isBee && finder.hasRoomForPollen };
    if ((hasRoom.nectar && nectar > WORTH_LEVEL) || (hasRoom.pollen && pollen > WORTH_LEVEL)) return null;
    let reason: MessageKey = 'load.empty';
    if (isBee && !hasRoom.nectar && !hasRoom.pollen) reason = 'load.fullBoth';
    else if (!hasRoom.nectar && nectar > LEFTOVER_LEVEL) reason = 'load.fullNectar';
    else if (isBee && !hasRoom.pollen && pollen > LEFTOVER_LEVEL) reason = 'load.fullPollen';
    const isFull = reason !== 'load.empty';
    const leadsToFlower = step?.flower !== undefined;
    let way: MessageKey = 'actions.takeOff';
    if (step?.messageKey === 'steps.goHome' || (isFull && !leadsToFlower)) way = 'load.home';
    else if (leadsToFlower || guide.wayOn.flower >= 0) way = 'load.next';
    return { key: 'up', label: t(way), note: t(reason), progress: 0 };
  }

  /** The most useful key at the moment. */
  private findCall(self: SelfState, hasWork: boolean, shouldTakeOff: boolean, wayOn: Call | null): Call | null {
    const isWorking = hasWork && this.isHeld(Button.use);
    if (shouldTakeOff && !isWorking) return { key: 'up', label: t('actions.takeOff'), progress: 0 };
    // somebody else in the water who needs help comes first
    if (self.swim > 0 && !hasWork && self.hp > 0 && self.energy > 0) {
      const { swim } = this.context.game.predictor.body;
      return { key: 'up', label: t('actions.leaveWater'), progress: 1 - swim / SWIM_S };
    }
    if (wayOn) return wayOn;
    if (hasWork) {
      const label = workLabel(self.hint, this.nameOfOther(self));
      const note = PRESSED.has(self.hint) ? t('actions.pressKey') : undefined;
      return { key: 'use', label, note, progress: this.progressOf(self) };
    }
    if (this.canLand) return { key: 'use', label: this.landingLabel(), progress: 0 };
    // Players with touch controls see where the stick is.
    if (this.hoverSeconds > SECONDS_BEFORE_FLY_HINT && !usesTouch())
      return { key: 'fwd', label: t('actions.flyOut'), progress: 0 };
    return null;
  }

  /** The ring is full. Where the player goes on is told at once. */
  private showFinished(text: string, wayOn: Call | null) {
    this.root.classList.add('on');
    this.root.classList.remove('work', 'now', 'spent');
    this.ring.style.setProperty('--v', '1');
    setMarkup(this.key, svg('check'));
    setText(this.how, wayOn ? text : '');
    setText(this.label, wayOn ? wayOn.label : text);
  }

  private show(self: SelfState, { key, label, progress, note }: Call) {
    const { game } = this.context;
    const isUse = key === 'use';
    const isHeld = this.isHeld(isUse ? Button.use : Button.up) || (!isUse && game.flight.isWaiting);
    const zoneEnd = self.zoneStart + self.zoneWidth;
    const isTimed = isUse && self.zoneStart > 0;
    const isInZone = isTimed && isHeld && progress >= self.zoneStart && progress <= zoneEnd;
    const isSpent = isUse && !!self.mustRelease;
    if (isInZone && !this.isInZone) this.context.cue('zone');
    this.isInZone = isInZone;
    if (isTimed) this.tips.showOnce('tips.timing', 9);

    this.root.classList.toggle('work', isTimed);
    this.root.classList.toggle('now', isInZone);
    this.root.classList.toggle('spent', isSpent);
    this.root.classList.toggle('on', isHeld);
    this.root.classList.toggle('learn', (game.guide.duty?.step ?? NO_LESSON) !== NO_LESSON);
    const { style } = this.ring;
    if (isTimed) {
      style.setProperty('--z', self.zoneStart.toFixed(3));
      style.setProperty('--w', self.zoneWidth.toFixed(3));
    }
    style.setProperty('--demo', isTimed ? (self.zoneStart + self.zoneWidth * DEMO_RELEASE).toFixed(3) : '1');
    style.setProperty('--v', clamp(progress).toFixed(3));
    setMarkup(this.key, keycap(key));
    const how = note ?? t(isTimed ? 'actions.holdToZone' : 'actions.holdKey');
    setText(this.how, isInZone || isSpent ? '' : how);
    if (isInZone) setText(this.label, t('actions.releaseNow'));
    else setText(this.label, isSpent ? t('actions.releaseFirst') : label);
  }

  private isLandingNear(): boolean {
    const { spot, busy } = this.context.game.assist;
    return !!spot && (spot.distance < LANDING_DISTANCE || busy === 'land');
  }

  private landingLabel(): string {
    const { assist, world } = this.context.game;
    const flowerId = assist.spot!.id;
    if (flowerId < 0) return t('actions.land');
    const species = FLOWERS[world.flowers[flowerId]!.species];
    return species ? t('actions.landOn', { flower: flowerName(species.key) }) : t('actions.land');
  }

  /** Name of the bee that the work is about. */
  private nameOfOther(self: SelfState): string {
    return this.context.game.net.remotes.get(self.hintTarget)?.net.name ?? '';
  }

  /** The last progress from the server plus what the inputs still on their way will add. */
  private progressOf(self: SelfState): number {
    // In the cell the ring is full when the hole is large enough: the rest of the way out needs no key.
    const goal = self.mode === Mode.cell ? HATCH.open : 1;
    if (!self.pace) return self.workProgress / goal;
    let heldTicks = 0;
    for (const input of this.context.game.predictor.pending) if (input.btn & Button.use) heldTicks++;
    return Math.min(1, (self.workProgress + self.pace * heldTicks * DT) / goal);
  }
}
