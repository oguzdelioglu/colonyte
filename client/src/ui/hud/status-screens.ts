// The moments in which the player cannot simply go on: caught, wounded, or part of a heat ball.
import { Mode } from '../../../../shared/actions.ts';
import { Btn, Kind } from '../../../../shared/constants.ts';
import { Flag, type SelfState } from '../../../../shared/protocol.ts';
import { amount, t } from '../../i18n/index.ts';
import { HEX, h, hexSvg, html, keycap, rich, show, svg, text, touch } from '../dom.ts';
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
const BALL_DEADLY_HEAT = 44;
/** Bees this near belong to the same heat ball. */
const BALL_RADIUS = 5;

function createHeldScreen(onTap: () => void) {
  const title = h('h2', 'sh', {}, t('actions.breakFree'));
  const note = h('p', 'sh');
  const meter = h('div', 'meter', {}, h('i'));
  const button = h(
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
    t('actions.breakFree'),
  );
  return { root: h('div', 'mash', {}, title, note, meter, button), title, note, meter, button };
}

function createHelpButton(onHelp: () => void) {
  const button = h('button', 'btn hot', { type: 'button', tabindex: -1, onclick: onHelp });
  html(button, `${touch() ? svg('sos') : keycap('use')} ${t('actions.callHelp')}`);
  return button;
}

function createGiveUpButton(onGiveUp: () => void) {
  let timer = 0;
  const cancel = () => clearTimeout(timer);
  const button = h('button', 'btn', {
    type: 'button',
    tabindex: -1,
    onpointerdown: () => {
      timer = window.setTimeout(onGiveUp, GIVE_UP_HOLD_MS);
    },
    onpointerup: cancel,
    onpointerleave: cancel,
  });
  html(
    button,
    `${touch() ? '' : keycap('give')} ${t('actions.giveUp')} <small style="opacity:.7">(${t('actions.hold')})</small>`,
  );
  return button;
}

function createDownScreen(onHelp: () => void, onGiveUp: () => void) {
  const seconds = h('span');
  const countdown = h('div', 'count');
  countdown.innerHTML = hexSvg(`<path class="a" d="${HEX}"/><path class="p" pathLength="1" d="${HEX}"/>`);
  countdown.append(seconds);
  const root = h(
    'div',
    'down',
    {},
    h('h2', 'sh', {}, t('play.down')),
    countdown,
    h('p', 'sh', {}, t('play.downNote')),
    h('div', 'row', {}, createHelpButton(onHelp), createGiveUpButton(onGiveUp)),
  );
  return { root, countdown, seconds };
}

function createBallScreen() {
  const deadlyMark = ((BALL_DEADLY_HEAT - BALL_START_HEAT) / BALL_HEAT_RANGE) * 100;
  const title = h('b', 'sh');
  const meter = h('div', 'meter', {}, h('i'), h('u', '', { style: `left:${deadlyMark}%` }));
  const note = h('span', 'sh');
  return { root: h('div', 'ball', {}, title, meter, note), title, meter, note };
}

export class StatusScreens {
  private readonly context: HudContext;
  private readonly onHelp: () => void;
  private held!: ReturnType<typeof createHeldScreen>;
  private down!: ReturnType<typeof createDownScreen>;
  private ball!: ReturnType<typeof createBallScreen>;

  constructor(context: HudContext, onHelp: () => void) {
    this.context = context;
    this.onHelp = onHelp;
  }

  get roots(): HTMLElement[] {
    return [this.held.root, this.down.root, this.ball.root];
  }

  build() {
    this.held = createHeldScreen(() => this.tapToBreakFree());
    this.down = createDownScreen(this.onHelp, () => this.context.session.giveUp());
    this.ball = createBallScreen();
  }

  hide() {
    for (const root of this.roots) show(root, false);
  }

  update(self: SelfState) {
    this.updateHeld(self);
    this.updateDown(self);
    this.updateBall(self);
  }

  private tapToBreakFree() {
    const { input } = this.context.game;
    input.touchBtn |= Btn.up;
    setTimeout(() => {
      input.touchBtn &= ~Btn.up;
    }, TAP_MS);
  }

  private updateHeld(self: SelfState) {
    const isHeld = self.mode === Mode.held && self.hp > 0;
    show(this.held.root, isHeld);
    if (!isHeld) return;
    const isTouch = touch();
    show(this.held.button, isTouch);
    show(this.held.title, !isTouch);
    const cause = rich(t(hasFlag(self, Flag.web) ? 'play.caughtInWeb' : 'play.heldByHornet'));
    const advice = isTouch ? t('actions.breakFreeTouch') : rich(t('actions.breakFreeKeys'));
    html(this.held.note, `${cause}. ${advice}`);
    this.held.meter.style.setProperty('--v', self.prog.toFixed(3));
  }

  private updateDown(self: SelfState) {
    const isDown = self.hp <= 0 && self.mode !== Mode.dead;
    show(this.down.root, isDown);
    this.context.root.classList.toggle('isdown', isDown);
    if (!isDown) return;
    text(this.down.seconds, String(Math.max(0, Math.ceil(self.prog * RESCUE_SECONDS))));
    this.down.countdown.style.setProperty('--v', self.prog.toFixed(3));
  }

  /** Bees see the heat of the ball, the hornet in the middle sees how many bees hold it. */
  private updateBall(self: SelfState) {
    const isClinging = self.mode === Mode.cling;
    const isVisible = isClinging || (self.kind === Kind.hornet && self.clingers > 0);
    show(this.ball.root, isVisible);
    if (!isVisible) return;
    this.ball.meter.style.setProperty('--v', self.meter.toFixed(3));
    if (isClinging) {
      const heat = amount(BALL_START_HEAT + self.meter * BALL_HEAT_RANGE, 1);
      text(this.ball.title, `${t('play.heatBall')}: ${heat} °C`);
      text(this.ball.note, t('play.heatBallBees', { n: this.countBeesInBall(self) }));
    } else {
      text(this.ball.title, t('play.beesClinging', { n: self.clingers }));
      text(this.ball.note, t('play.shakeOff'));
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
