// The moments in which the player cannot simply go on: caught, wounded, or part of a heat ball.
import { Mode } from '../../../../shared/actions.ts';
import { BALL, Button, Kind } from '../../../../shared/constants.ts';
import { Flag, type SelfState } from '../../../../shared/protocol.ts';
import { amount, t } from '../../i18n/index.ts';
import {
  createElement,
  HEXAGON_PATH,
  hexSvg,
  keycap,
  rich,
  setMarkup,
  setText,
  setVisible,
  svg,
  usesTouch,
} from '../dom.ts';
import { hasFlag } from '../player-state.ts';
import type { HudContext } from './context.ts';

/** How long the button for giving up must be held. */
const GIVE_UP_HOLD_MS = 900;
/** A tap on the button for breaking free counts as a key press of this length. */
const TAP_MS = 55;
/** A wounded bee can be saved for so long. */
const RESCUE_SECONDS = 60;
/** Temperatures of a heat ball in °C: at the start, over the whole meter, and where it kills the hornet. */
const BALL_START_HEAT = 33;
const BALL_HEAT_RANGE = 13;
const BALL_DEADLY_HEAT = BALL.lethal;
/** From here on the hornet in the middle is warned (°C). */
const BALL_DANGEROUS_HEAT = BALL.lethal - 2.5;
/** Bees this near belong to the same heat ball. */
const BALL_RADIUS = 5;

/** A meter that is filled by tapping. `mark`: with a line in the middle, from which the player is winning. */
function createMashScreen(label: string, onTap: () => void, mark = false) {
  const title = createElement('h2', 'sh', {}, label);
  const note = createElement('p', 'sh');
  const meter = createElement('div', 'meter', {}, createElement('i'));
  if (mark) meter.append(createElement('u', '', { style: 'left:50%' }));
  const button = createElement(
    'button',
    'btn',
    {
      type: 'button',
      tabindex: -1,
      onpointerdown: (event) => {
        event.preventDefault();
        onTap();
      },
    },
    label,
  );
  return { root: createElement('div', 'mash', {}, title, note, meter, button), title, note, meter, button };
}

function createHelpButton(onHelp: () => void) {
  const button = createElement('button', 'btn hot', { type: 'button', tabindex: -1, onclick: onHelp });
  setMarkup(button, `${usesTouch() ? svg('sos') : keycap('use')} ${t('actions.callHelp')}`);
  return button;
}

function createGiveUpButton(onGiveUp: () => void) {
  let timer = 0;
  const cancel = () => clearTimeout(timer);
  const button = createElement('button', 'btn', {
    type: 'button',
    tabindex: -1,
    onpointerdown: () => {
      timer = window.setTimeout(onGiveUp, GIVE_UP_HOLD_MS);
    },
    onpointerup: cancel,
    onpointerleave: cancel,
  });
  setMarkup(
    button,
    `${usesTouch() ? '' : keycap('give')} ${t('actions.giveUp')} <small style="opacity:.7">(${t('actions.hold')})</small>`,
  );
  return button;
}

function createDownScreen(onHelp: () => void, onGiveUp: () => void) {
  const seconds = createElement('span');
  const countdown = createElement('div', 'count');
  countdown.innerHTML = hexSvg(
    `<path class="a" d="${HEXAGON_PATH}"/><path class="p" pathLength="1" d="${HEXAGON_PATH}"/>`,
  );
  countdown.append(seconds);
  const root = createElement(
    'div',
    'down',
    {},
    createElement('h2', 'sh', {}, t('play.down')),
    countdown,
    createElement('p', 'sh', {}, t('play.downNote')),
    createElement('div', 'row', {}, createHelpButton(onHelp), createGiveUpButton(onGiveUp)),
  );
  return { root, countdown, seconds };
}

function createBallScreen() {
  const deadlyMark = ((BALL_DEADLY_HEAT - BALL_START_HEAT) / BALL_HEAT_RANGE) * 100;
  const title = createElement('b', 'sh');
  const meter = createElement(
    'div',
    'meter',
    {},
    createElement('i'),
    createElement('u', '', { style: `left:${deadlyMark}%` }),
  );
  const note = createElement('span', 'sh');
  return { root: createElement('div', 'ball', {}, title, meter, note), title, meter, note };
}

export class StatusScreens {
  private readonly context: HudContext;
  private readonly onHelp: () => void;
  private held!: ReturnType<typeof createMashScreen>;
  private wrestling!: ReturnType<typeof createMashScreen>;
  private down!: ReturnType<typeof createDownScreen>;
  private ball!: ReturnType<typeof createBallScreen>;

  constructor(context: HudContext, onHelp: () => void) {
    this.context = context;
    this.onHelp = onHelp;
  }

  /** The screens that lie over the picture. */
  get roots(): HTMLElement[] {
    return [this.held.root, this.wrestling.root, this.down.root];
  }

  /** The heat ball stands among the news. */
  get ballRoot(): HTMLElement {
    return this.ball.root;
  }

  build() {
    this.held = createMashScreen(t('actions.breakFree'), () => this.tap(Button.up));
    this.wrestling = createMashScreen(t('actions.wrestle'), () => this.tap(Button.attack), true);
    this.down = createDownScreen(this.onHelp, () => this.context.session.giveUp());
    this.ball = createBallScreen();
  }

  hide() {
    for (const root of [...this.roots, this.ballRoot]) setVisible(root, false);
  }

  update(self: SelfState) {
    this.updateHeld(self);
    this.updateWrestling(self);
    this.updateDown(self);
    this.updateBall(self);
  }

  private tap(button: number) {
    const { input } = this.context.game;
    input.touchButtons |= button;
    setTimeout(() => {
      input.touchButtons &= ~button;
    }, TAP_MS);
  }

  private updateHeld(self: SelfState) {
    const isHeld = self.mode === Mode.held && self.hp > 0;
    setVisible(this.held.root, isHeld);
    if (!isHeld) return;
    const isTouch = usesTouch();
    setVisible(this.held.button, isTouch);
    setVisible(this.held.title, !isTouch);
    const cause = rich(t(hasFlag(self, Flag.web) ? 'play.caughtInWeb' : 'play.heldByHornet'));
    const advice = isTouch ? t('actions.breakFreeTouch') : rich(t('actions.breakFreeKeys'));
    setMarkup(this.held.note, `${cause}. ${advice}`);
    this.held.meter.style.setProperty('--v', self.workProgress.toFixed(3));
  }

  /** Above the middle of the meter the player has the upper hand. */
  private updateWrestling(self: SelfState) {
    const isWrestling = self.mode === Mode.grapple;
    const { root, button, title, note, meter } = this.wrestling;
    setVisible(root, isWrestling);
    if (!isWrestling) return;
    const isTouch = usesTouch();
    setVisible(button, isTouch);
    setVisible(title, !isTouch);
    const isAhead = self.meter > 0.5;
    const state = t(isAhead ? 'play.wrestlingAhead' : 'play.wrestlingBehind');
    const advice = isTouch ? t('actions.breakFreeTouch') : rich(t('actions.wrestleKeys'));
    setMarkup(note, `${self.meter === 0.5 ? t('play.wrestling') : state}. ${advice}`);
    root.classList.toggle('losing', !isAhead);
    meter.style.setProperty('--v', self.meter.toFixed(3));
  }

  private updateDown(self: SelfState) {
    const isDown = self.hp <= 0 && self.mode !== Mode.dead;
    setVisible(this.down.root, isDown);
    this.context.root.classList.toggle('isdown', isDown);
    if (!isDown) return;
    setText(this.down.seconds, String(Math.max(0, Math.ceil(self.workProgress * RESCUE_SECONDS))));
    this.down.countdown.style.setProperty('--v', self.workProgress.toFixed(3));
  }

  /** Bees see the heat of the ball, the hornet in the middle also sees how many bees hold it and how to get out. */
  private updateBall(self: SelfState) {
    const isClinging = self.mode === Mode.cling;
    const isVisible = isClinging || (self.kind === Kind.hornet && self.clingers > 0);
    setVisible(this.ball.root, isVisible);
    if (!isVisible) return;
    this.ball.meter.style.setProperty('--v', self.meter.toFixed(3));
    const temperature = BALL_START_HEAT + self.meter * BALL_HEAT_RANGE;
    const heat = amount(temperature, 1);
    const isTooHot = !isClinging && temperature > BALL_DANGEROUS_HEAT;
    this.ball.root.classList.toggle('hot', isTooHot);
    if (isClinging) {
      setText(this.ball.title, `${t('play.heatBall')}: ${heat} °C`);
      setText(this.ball.note, t('play.heatBallBees', { n: this.countBeesInBall(self) }));
    } else {
      setText(this.ball.title, t('play.beesClinging', { n: self.clingers, heat }));
      setMarkup(this.ball.note, rich(t(isTooHot ? 'play.tooHot' : 'play.shakeOff')));
    }
  }

  private countBeesInBall(self: SelfState): number {
    const { game } = this.context;
    let count = 1;
    for (const [id, remote] of game.net.remotes) {
      const bee = game.seen(id);
      if (remote.net.kind !== Kind.bee || !bee || bee.mode !== Mode.cling) continue;
      if (Math.hypot(bee.x - self.x, bee.y - self.y, bee.z - self.z) < BALL_RADIUS) count++;
    }
    return count;
  }
}
