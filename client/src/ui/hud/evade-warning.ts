// The warning before an attack: a comb cell around the bee that closes in as the strike comes nearer. It flashes at the
// last moment, when a dash avoids all damage. The mouse is different: it flashes when the mouse no longer follows the bee.
import { Mode } from '../../../../shared/actions.ts';
import { DASH } from '../../../../shared/constants.ts';
import { Flag, type SelfState } from '../../../../shared/protocol.ts';
import { MOUSE_BITE } from '../../../../shared/wild.ts';
import { clamp } from '../../engine/math.ts';
import type { Aim } from '../../game/threat.ts';
import { t } from '../../i18n/index.ts';
import { createElement, HEXAGON_PATH, hexSvg, keycap, setMarkup, setVisible } from '../dom.ts';
import { dashOf, hasFlag } from '../player-state.ts';
import type { HudContext } from './context.ts';

/** How long the praise for a dodge stays. */
const DODGED_SECONDS = 2.4;
/** Size of the closing cell at the start of the attack; it ends at 1. */
const START_SCALE = 2.7;
const SCALE_RANGE = 1.7;

export class EvadeWarning {
  root!: HTMLElement;
  private readonly context: HudContext;
  private ring!: HTMLElement;
  private label!: HTMLElement;
  /** Seconds left for the praise after a dodge. */
  private dodgedFor = 0;

  constructor(context: HudContext) {
    this.context = context;
  }

  build() {
    this.label = createElement('b', 'sh');
    this.ring = createElement('span', 'er');
    this.ring.innerHTML = hexSvg(`<path class="o" d="${HEXAGON_PATH}"/><path class="c" d="${HEXAGON_PATH}"/>`);
    this.root = createElement('div', 'evade', {}, this.ring, this.label);
  }

  praiseDodge() {
    this.dodgedFor = DODGED_SECONDS;
  }

  endPraise() {
    this.dodgedFor = 0;
  }

  update(self: SelfState, dt: number) {
    const { aim } = this.context.game.threats;
    const canAct = self.hp > 0 && self.mode !== Mode.held;
    if (this.dodgedFor > 0) this.dodgedFor -= dt;
    const isVisible = canAct && (!!aim || this.dodgedFor > 0);
    setVisible(this.root, isVisible);
    this.context.root.classList.toggle('aiming', !!aim && isVisible);
    if (!isVisible) return;
    this.moveToBee();
    if (aim) this.showAttack(aim, self);
    else this.showPraise();
  }

  private showPraise() {
    this.root.className = 'evade slip';
    setMarkup(this.label, t('play.dodged'));
  }

  private moveToBee() {
    const { game } = this.context;
    const bee = game.predictor.view;
    const point = game.project(bee.x, bee.y, bee.z);
    const x = point ? point[0] : game.view.w / 2;
    const y = point ? point[1] : game.view.h * 0.55;
    this.root.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }

  private showAttack(aim: Aim, self: SelfState) {
    const progress = clamp(aim.elapsed / aim.seconds);
    const secondsLeft = aim.seconds - aim.elapsed;
    // on the comb a few quick steps are enough, and there is hardly room for a dash
    const isMouse = aim.kind === 'mouse';
    const canDash =
      !isMouse && hasFlag(self, Flag.dash) && dashOf(self, this.context.game.predictor.body.dash).ready > 0;
    const lastMoment = isMouse ? MOUSE_BITE.lockSeconds : DASH.safe;
    this.root.className = `evade${secondsLeft < lastMoment ? ' now' : ''}${canDash ? '' : ' no'}`;
    this.ring.style.setProperty('--z', (START_SCALE - SCALE_RANGE * progress).toFixed(3));
    setMarkup(this.label, canDash ? `${keycap('dash')} ${t('actions.evade')}` : t('actions.getAway'));
  }
}
