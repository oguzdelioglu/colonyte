// What the bee takes flies from it into the gauge, sip by sip, and back again when it unloads. Pollen has the colour of the
// flower.
import { Hint } from '../../../../shared/actions.ts';
import { Button } from '../../../../shared/constants.ts';
import type { SelfState } from '../../../../shared/protocol.ts';
import { toCss } from '../../bee/looks.ts';
import { flowOf, type Stock, worldColorOf } from '../../game/loads.ts';
import { createElement } from '../dom.ts';
import { calm } from '../store.ts';
import type { HudContext } from './context.ts';
import type { Gauges } from './gauges.ts';

/** Seconds between two sips, and the smallest one that is shown (share of the gauge). */
const PAUSE_SECONDS = 0.22;
const SMALLEST_SIP = 0.006;
const FLIGHT_MS = 430;
/** The way is a bow this high (px), drawn with so many points. */
const BOW = 56;
const POINTS = [0, 0.2, 0.4, 0.6, 0.8, 1];
/** They start slowly and hurry towards the end. */
const EASING = 'cubic-bezier(0.45, 0.05, 0.75, 0.85)';

const levelOf = (self: SelfState, stock: Stock) => (stock === 'energy' ? self.energy / 100 : self[stock]);

type Spot = readonly [x: number, y: number];

/** The frames of the animation from one place of the screen to another. */
function bow([x0, y0]: Spot, [x1, y1]: Spot): Keyframe[] {
  const top = Math.min(y0, y1) - BOW;
  const middle = (x0 + x1) / 2;
  return POINTS.map((share) => {
    const rest = 1 - share;
    const weights = [rest * rest, 2 * rest * share, share * share] as const;
    const x = weights[0] * x0 + weights[1] * middle + weights[2] * x1;
    const y = weights[0] * y0 + weights[1] * top + weights[2] * y1;
    return { translate: `${x.toFixed(1)}px ${y.toFixed(1)}px`, scale: share === 0 || share === 1 ? 0.5 : 1 };
  });
}

export class LoadFlights {
  readonly root = createElement('div', 'sips', { 'aria-hidden': 'true' });
  private readonly context: HudContext;
  private readonly gauges: Gauges;
  /** The work that goes on, and the levels that have been shown already. */
  private hint: number = Hint.none;
  private readonly shown: Record<Stock, number> = { nectar: 0, pollen: 0, water: 0, resin: 0, jelly: 0, energy: 0 };
  private pause = 0;

  constructor(context: HudContext, gauges: Gauges) {
    this.context = context;
    this.gauges = gauges;
  }

  /** Runs in every frame. */
  update(self: SelfState, dt: number) {
    this.pause -= dt;
    const isHeld = !!(this.context.game.input.buttons & Button.use) && self.hp > 0;
    const flow = isHeld ? flowOf(self.hint) : undefined;
    if (!flow || self.hint !== this.hint) {
      this.hint = flow ? self.hint : Hint.none;
      for (const stock of Object.keys(this.shown) as Stock[]) this.shown[stock] = levelOf(self, stock);
      return;
    }
    if (this.pause > 0) return;
    const sip = (stock: Stock) => (levelOf(self, stock) - this.shown[stock]) * (flow.isGiven ? -1 : 1);
    const stock = flow.stocks.reduce((best, other) => (sip(other) > sip(best) ? other : best));
    if (sip(stock) < SMALLEST_SIP) return;
    this.shown[stock] = levelOf(self, stock);
    this.pause = PAUSE_SECONDS;
    this.context.cue('sip', self.workProgress);
    if (!calm()) this.fly(stock, self, flow.isGiven);
  }

  private fly(stock: Stock, { pollenSp }: SelfState, isGiven: boolean) {
    const { game } = this.context;
    const { left, top, width, height } = this.gauges.cellOf(stock).getBoundingClientRect();
    const { x, y, z } = game.predictor.view;
    const bee = game.project(x, y, z);
    if (!bee || !width) return;
    const cell: Spot = [left + width / 2, top + height / 2];
    const body: Spot = [bee[0], bee[1]];
    const drop = createElement('i', '', { style: `--k:${toCss(worldColorOf(stock, pollenSp))}` });
    this.root.append(drop);
    const frames = isGiven ? bow(cell, body) : bow(body, cell);
    drop.animate(frames, { duration: FLIGHT_MS, easing: EASING }).onfinish = () => {
      drop.remove();
      if (!isGiven) this.gauges.pulse(stock);
    };
    if (isGiven) this.gauges.pulse(stock);
  }
}
