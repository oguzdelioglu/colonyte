// Feedback for hits: arrows around the middle that point to where damage came from, and the mark of an own hit.
import { bearing } from '../../../../shared/seasons.ts';
import { createElement, flash, type IconName, setMarkup, svg } from '../dom.ts';
import { FOE_LOOKS } from '../foes.ts';
import type { HudContext } from './context.ts';

const ARROWS = 3;
/** Causes that come from no direction. */
const CAUSES_WITHOUT_DIRECTION = new Set(['cold', 'hunger', 'heat', 'age', 'ball']);

function causeIcon(cause: string): IconName {
  if (cause === 'sting') return 'sting';
  return cause in FOE_LOOKS ? FOE_LOOKS[cause as keyof typeof FOE_LOOKS].icon : 'alarm';
}

export class DamageFeedback {
  /** They take turns, so that several hits are visible at once. */
  arrows: HTMLElement[] = [];
  /** Appears in the middle when the player hits. */
  readonly hitMark = createElement('i', 'tick');
  private readonly context: HudContext;

  constructor(context: HudContext) {
    this.context = context;
  }

  build() {
    this.arrows = Array.from({ length: ARROWS }, () => createElement('i', 'dmg'));
  }

  showHit(isEnd: boolean) {
    this.hitMark.className = isEnd ? 'tick kill' : 'tick';
    flash(this.hitMark);
  }

  /** The player was hurt from the point (x, z). */
  showDamage(x: number, z: number, cause: string) {
    const { game } = this.context;
    const dx = x - game.predictor.view.x;
    const dz = z - game.predictor.view.z;
    if (Math.hypot(dx, dz) < 0.05 || CAUSES_WITHOUT_DIRECTION.has(cause)) return;
    const arrow = this.arrows.shift()!;
    this.arrows.push(arrow);
    const angle = bearing(dx, dz) + game.input.yaw;
    arrow.style.transform = `rotate(${angle}rad)`;
    // The symbol inside turns back, so that it stays upright.
    setMarkup(arrow, `<span style="transform:rotate(${-angle}rad)">${svg(causeIcon(cause))}</span>`);
    flash(arrow);
  }
}
