// What the work key does right now: the label, the ring that fills while the key is held, and for timed work the bright
// zone in which to let go.
import { Hint, Mode } from '../../../../shared/actions.ts';
import { Button, DT } from '../../../../shared/constants.ts';
import type { SelfState } from '../../../../shared/protocol.ts';
import { FLOWERS } from '../../../../shared/world.ts';
import { clamp } from '../../engine/math.ts';
import { flowerName, t, workLabel } from '../../i18n/index.ts';
import { createElement, HEXAGON_PATH, hexSvg, keycap, setMarkup, setText, setVisible } from '../dom.ts';
import type { HudContext } from './context.ts';
import type { Tips } from './tips.ts';

/** Result of the last timed press. */
const GRADE = { early: 0, slow: 1, fine: 2 } as const;
/** After this many slow presses in a row a tip explains the timing. */
const SLOW_PRESSES_BEFORE_TIP = 3;
/** Closer than this a landing place is offered. */
const LANDING_DISTANCE = 34;

const RING = `<path class="a" d="${HEXAGON_PATH}"/><path class="z" pathLength="1" d="${HEXAGON_PATH}"/><path class="p" pathLength="1" d="${HEXAGON_PATH}"/>`;

function gradeText(grade: number, series: number): string {
  if (grade === GRADE.fine) return `${t('actions.gradeFine')}${series > 1 ? ` ×${series}` : ''}`;
  return t(grade ? 'actions.gradeSlow' : 'actions.gradeEarly');
}

/** Whether the hint of the server is work for the key, not a landing or something the player only looks at. */
function isWork({ hint, mode }: SelfState): boolean {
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
  private label!: HTMLElement;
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
    this.label = createElement('span', 'sh');
    this.ring = createElement('span', 'ring');
    this.ring.innerHTML = hexSvg(RING);
    this.ring.append(this.key);
    this.grade = createElement('b', 'grade sh', { role: 'status' });
    this.root = createElement('div', 'prompt', {}, this.ring, this.label);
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

  /** Returns whether there is something to do. */
  update(self: SelfState): boolean {
    const canAct = self.hp > 0 && self.mode !== Mode.held;
    const hasWork = canAct && isWork(self);
    this.canLand = canAct && !hasWork && self.mode === Mode.fly && this.isLandingNear();
    let label = '';
    if (hasWork) label = workLabel(self.hint, this.nameOfOther(self));
    else if (this.canLand) label = this.landingLabel();
    const progress = hasWork ? this.progressOf(self) : 0;

    const isHeld = !!(this.context.game.input.buttons & Button.use);
    const isTimed = !!label && self.zoneStart > 0;
    const isInZone = isTimed && isHeld && progress >= self.zoneStart && progress <= self.zoneStart + self.zoneWidth;
    const isSpent = !!label && !!self.mustRelease;
    if (isInZone && !this.isInZone) this.context.cue('zone');
    this.isInZone = isInZone;
    if (isInZone) label = t('actions.releaseNow');
    else if (isSpent) label = t('actions.releaseFirst');
    if (isTimed) this.tips.showOnce('tips.timing', 9);

    this.root.classList.toggle('work', isTimed);
    this.root.classList.toggle('now', isInZone);
    this.root.classList.toggle('spent', isSpent);
    if (isTimed) {
      this.ring.style.setProperty('--z', self.zoneStart.toFixed(3));
      this.ring.style.setProperty('--w', self.zoneWidth.toFixed(3));
    }
    setVisible(this.root, !!label);
    if (label) {
      setMarkup(this.key, keycap('use'));
      setText(this.label, label);
      this.ring.style.setProperty('--v', clamp(progress).toFixed(3));
      this.root.classList.toggle('on', isHeld);
    }
    return !!label;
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
    if (!self.pace) return self.workProgress;
    let heldTicks = 0;
    for (const input of this.context.game.predictor.pending) if (input.btn & Button.use) heldTicks++;
    return Math.min(1, self.workProgress + self.pace * heldTicks * DT);
  }
}
