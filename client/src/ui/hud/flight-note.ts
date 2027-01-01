// Why the player cannot fly, or soon no longer: two lines above the bee, and a cell around the symbol that fills while
// the bee gets ready. What is told is decided in game/flight-check.ts.
import { Hint, Mode } from '../../../../shared/actions.ts';
import type { Grounding } from '../../../../shared/grounding.ts';
import type { SelfState } from '../../../../shared/protocol.ts';
import type { FlightNotice, FlightStage } from '../../game/flight-check.ts';
import { type MessageKey, t, workLabel } from '../../i18n/index.ts';
import {
  createElement,
  escapeHtml,
  HEXAGON_PATH,
  hexSvg,
  type IconName,
  keycap,
  rich,
  setMarkup,
  setText,
  setVisible,
  svg,
} from '../dom.ts';
import type { HudContext } from './context.ts';

/** On the ground, soon in the air, or already sinking: a title and what to do. */
type Lines = Record<'ground' | 'soon' | 'air', readonly [title: MessageKey, help: MessageKey]>;

const DAZED = ['flight.stunned', 'flight.stunnedHelp'] as const;
const TEXTS: Record<Grounding, Lines> = {
  cold: {
    ground: ['flight.cold', 'flight.coldHelp'],
    soon: ['flight.coldSoon', 'flight.coldSoonHelp'],
    air: ['flight.coldAir', 'flight.coldAirHelp'],
  },
  wet: {
    ground: ['flight.wet', 'flight.wetHelp'],
    soon: ['flight.wetSoon', 'flight.wetSoonHelp'],
    air: ['flight.wetAir', 'flight.wetAirHelp'],
  },
  tired: {
    ground: ['flight.tired', 'flight.tiredHelp'],
    soon: ['flight.tiredSoon', 'flight.tiredSoonHelp'],
    air: ['flight.tiredAir', 'flight.tiredAirHelp'],
  },
  clung: {
    ground: ['flight.clung', 'flight.clungHelp'],
    soon: ['flight.clung', 'flight.clungHelp'],
    air: ['flight.clungAir', 'flight.clungHelp'],
  },
  stunned: { ground: DAZED, soon: DAZED, air: DAZED },
};
const MOMENTS: Record<FlightStage, keyof Lines> = {
  waiting: 'ground',
  blocked: 'ground',
  fading: 'soon',
  sinking: 'air',
};
const SYMBOLS: Record<Grounding, IconName> = {
  cold: 'snow',
  wet: 'drop',
  tired: 'bolt',
  clung: 'alarm',
  stunned: 'star',
};
/** What the use key can do against having no strength. */
const MEALS = new Set<number>([
  Hint.rest,
  Hint.nectar,
  Hint.eat,
  Hint.ask,
  Hint.dew,
  Hint.drinkSap,
  Hint.secretion,
  Hint.eatPollen,
]);

const RING = ['a', 'p'].map((name) => `<path class="${name}" pathLength="1" d="${HEXAGON_PATH}"/>`).join('');

export class FlightNote {
  root!: HTMLElement;
  private readonly context: HudContext;
  private ring!: HTMLElement;
  private symbol!: HTMLElement;
  private title!: HTMLElement;
  private help!: HTMLElement;
  /** What is told at the moment: a sound announces the next thing. */
  private told = '';

  constructor(context: HudContext) {
    this.context = context;
  }

  build() {
    this.symbol = createElement('b');
    this.ring = createElement('span', 'fl-ring');
    this.ring.innerHTML = hexSvg(RING);
    this.ring.append(this.symbol);
    this.title = createElement('b');
    this.help = createElement('span');
    const say = createElement('div', 'fl-say sh', {}, this.title, this.help);
    this.root = createElement('div', 'flight', { role: 'status' }, this.ring, say);
    this.told = '';
  }

  update(self: SelfState) {
    const { notice } = this.context.game.flight;
    setVisible(this.root, !!notice);
    if (notice) this.show(notice, self);
    else this.told = '';
  }

  private show(notice: FlightNotice, self: SelfState) {
    const { reason, stage, share } = notice;
    const moment = MOMENTS[stage];
    const look = `flight ${reason} ${stage}`;
    if (look !== this.told) {
      this.told = look;
      this.root.className = look;
      this.context.cue('grounded');
    }
    const [title] = TEXTS[reason][moment];
    const seconds = Math.ceil(notice.seconds);
    const titleText = t(title, { n: self.clingers });
    setText(this.title, seconds > 0 ? `${titleText} · ${t('actions.seconds', { n: seconds })}` : titleText);
    setMarkup(this.help, this.helpFor(notice, self));
    setMarkup(this.symbol, svg(SYMBOLS[reason]));
    this.ring.style.setProperty('--v', stage === 'blocked' || stage === 'sinking' ? '1' : share.toFixed(3));
  }

  private helpFor({ reason, stage, isRaining }: FlightNotice, self: SelfState): string {
    const isOnGround = stage === 'waiting' || stage === 'blocked';
    if (isOnGround && reason === 'wet' && isRaining) return rich(t('flight.wetRainHelp'));
    if (isOnGround && reason === 'tired') {
      if (self.mode === Mode.fly) return rich(t('flight.tiredWaterHelp'));
      if (MEALS.has(self.hint)) return `${keycap('use')} ${escapeHtml(workLabel(self.hint))}`;
    }
    return rich(t(TEXTS[reason][MOMENTS[stage]][1]));
  }
}
