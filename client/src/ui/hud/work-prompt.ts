// Which key to press right now, and what it does. The key cap shows how: it goes down and up while the ring around it
// fills, until the player holds the real key. For timed work the bright zone of the ring is where to let go.
import { Hint, Mode } from '../../../../shared/actions.ts';
import { Button, DT } from '../../../../shared/constants.ts';
import { HATCH } from '../../../../shared/hatching.ts';
import { Flag, type SelfState } from '../../../../shared/protocol.ts';
import { FLOWERS } from '../../../../shared/world.ts';
import { clamp } from '../../engine/math.ts';
import { flowerName, NO_LESSON, t, workLabel } from '../../i18n/index.ts';
import { createElement, HEXAGON_PATH, hexSvg, keycap, setMarkup, setText, setVisible, usesTouch } from '../dom.ts';
import { hasFlag } from '../player-state.ts';
import type { HudContext } from './context.ts';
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
  if (hint <= Hint.land || hint === Hint.inspect || hint === Hint.dance) return false;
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
    setText(this.grade, gradeText(grade, series));
    this.grade.className = 'grade sh';
    // Reading the layout restarts the animation.
    void this.grade.offsetWidth;
    this.grade.className = `grade sh go g${grade}`;
    if (this.slowPresses >= SLOW_PRESSES_BEFORE_TIP) {
      this.slowPresses = 0;
      this.tips.show('tips.timing');
    }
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
    const call = this.findCall(self, hasWork, shouldTakeOff);
    setVisible(this.root, !!call);
    if (call) this.show(self, call);
    else this.isInZone = false;
    return hasWork || this.canLand;
  }

  /** The most useful key at the moment. */
  private findCall(self: SelfState, hasWork: boolean, shouldTakeOff: boolean): Call | null {
    const isWorking = hasWork && !!(this.context.game.input.buttons & Button.use);
    if (shouldTakeOff && !isWorking) return { key: 'up', label: t('actions.takeOff'), progress: 0 };
    if (hasWork)
      return { key: 'use', label: workLabel(self.hint, this.nameOfOther(self)), progress: this.progressOf(self) };
    if (this.canLand) return { key: 'use', label: this.landingLabel(), progress: 0 };
    // Players with touch controls see where the stick is.
    if (this.hoverSeconds > SECONDS_BEFORE_FLY_HINT && !usesTouch())
      return { key: 'fwd', label: t('actions.flyOut'), progress: 0 };
    return null;
  }

  private show(self: SelfState, { key, label, progress }: Call) {
    const { game } = this.context;
    const isUse = key === 'use';
    const isHeld = !!(game.input.buttons & (isUse ? Button.use : Button.up));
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
    setText(this.how, isInZone || isSpent ? '' : t(isTimed ? 'actions.holdToZone' : 'actions.holdKey'));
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
