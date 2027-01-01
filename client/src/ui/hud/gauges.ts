// The body of the player: comb cells that fill like honey, and below them the age or, for a hornet, the nest.
import { HEAT, jobForAge, Kind } from '../../../../shared/constants.ts';
import { Flag, type SelfState } from '../../../../shared/protocol.ts';
import { SURGE } from '../../../../shared/surge.ts';
import { clamp } from '../../engine/math.ts';
import { LOAD_COLORS, type Stock } from '../../game/loads.ts';
import { jobName, type MessageKey, t } from '../../i18n/index.ts';
import { createElement, flash, HEXAGON_PATH, hexSvg, type IconName, keycap, setText, setVisible, svg } from '../dom.ts';
import { perkRow } from '../perks.ts';
import { dashOf, hasFlag } from '../player-state.ts';
import type { HudContext } from './context.ts';
import { LOAD_LOOKS } from './load-looks.ts';

/** Smaller changes of the level are not drawn. */
const VISIBLE_CHANGE = 0.004;
/** A larger change makes the surface slosh. */
const SLOSH_CHANGE = 0.03;
const WAVE = '<path class="w" d="M-30 1.500q6.500-4 13 0t13 0 13 0 13 0 13 0 13 0V64H-30z"/>';
const CELL = `<path class="b" d="${HEXAGON_PATH}"/><g clip-path="url(#hx)"><g class="q">${WAVE}</g></g><path class="r" d="${HEXAGON_PATH}"/>`;

/** One comb cell. The variable --v of its style is the level, 0..1. */
class Gauge {
  readonly root: HTMLElement;
  private readonly label: HTMLElement;
  private level = -1;
  private shownLabel = '';
  private className = '';

  constructor(symbol: IconName, color: string, x: number, y: number, name: string, isLoad: boolean) {
    this.root = createElement('div', 'gz', {
      role: 'img',
      'data-symbol': symbol,
      'data-load': isLoad,
      'aria-label': name,
      style: `left:${x}px;top:${y}px;--k:${color}`,
    });
    this.root.innerHTML = `${hexSvg(CELL)}<div class="i">${svg(symbol)}<span></span></div>`;
    this.label = this.root.querySelector('span')!;
  }

  /** label: a number, or the markup of a key cap. */
  set(value: number, label = '', state = '') {
    const level = clamp(value);
    let className = `gz ${state}`.trim();
    const difference = Math.abs(level - this.level);
    if (difference > VISIBLE_CHANGE) {
      this.root.style.setProperty('--v', level.toFixed(3));
      if (difference > SLOSH_CHANGE) className += ' mv';
      this.level = level;
    }
    if (label !== this.shownLabel) {
      this.shownLabel = label;
      this.label.innerHTML = label;
    }
    if (className !== this.className) {
      this.className = className;
      this.root.className = className;
    }
  }
}

/** The cells stand in two rows; the upper one is shifted by half a cell. */
const COLUMN_WIDTH = 55;
const UPPER_ROW = { x: COLUMN_WIDTH / 2, y: 1 };
const LOWER_ROW = { x: 0, y: 50 };

function createGauges() {
  const gauge = (symbol: IconName, color: string, column: number, row: typeof UPPER_ROW, name: MessageKey) =>
    new Gauge(symbol, color, column * COLUMN_WIDTH + row.x, row.y, t(name), row === UPPER_ROW);
  const ofLoad = (stock: Stock, column: number, row: typeof UPPER_ROW, name: MessageKey) =>
    gauge(LOAD_LOOKS[stock].symbol, LOAD_COLORS[stock], column, row, name);
  return {
    energy: ofLoad('energy', 0, LOWER_ROW, 'status.energy'),
    health: gauge('heart', '#e8654a', 1, LOWER_ROW, 'status.health'),
    heat: gauge('therm', '#f08a3c', 2, LOWER_ROW, 'status.heat'),
    nectar: ofLoad('nectar', 0, UPPER_ROW, 'status.nectar'),
    pollen: ofLoad('pollen', 1, UPPER_ROW, 'status.pollen'),
    water: ofLoad('water', 2, UPPER_ROW, 'status.water'),
    resin: ofLoad('resin', 3, UPPER_ROW, 'status.resin'),
    jelly: ofLoad('jelly', 3, LOWER_ROW, 'status.royalJelly'),
    dash: gauge('dash', '#ffe9b0', 4, LOWER_ROW, 'actions.dash'),
    surge: gauge('surge', '#ffc93d', 5, LOWER_ROW, 'controls.surge'),
  };
}

const LOW_ENERGY = 22;
const LOW_HEALTH = 35;
/** Body temperature above which a bee is too hot, °C. Below HEAT.takeoff it is cold. */
const HOT = 42;
/** The gauge of the temperature begins at 14 °C and is full at 46 °C. */
const GAUGE_MIN_HEAT = 14;
const GAUGE_HEAT_RANGE = 32;
/** Smaller loads are not shown, and with more than this there is no more room. */
const MIN_LOAD = 0.015;
const MIN_JELLY = 0.03;
const FULL_LOAD = 0.97;
/** A cell swells a little when something arrives in it. */
const PULSE = { scale: [1, 1.14, 1] };
const PULSE_MS = 220;

const HEAT_LOOKS = {
  cold: { state: 'cold', color: '#79b8ff' },
  normal: { state: '', color: '#f08a3c' },
  hot: { state: 'low', color: '#ff5a30' },
};

function heatLook(heat: number) {
  if (heat < HEAT.takeoff) return HEAT_LOOKS.cold;
  return heat > HOT ? HEAT_LOOKS.hot : HEAT_LOOKS.normal;
}

export class Gauges {
  /** The comb cells. */
  cells!: HTMLElement;
  /** The line with age and abilities. */
  life!: HTMLElement;
  private readonly context: HudContext;
  private gauges!: ReturnType<typeof createGauges>;
  private lifeText!: HTMLElement;
  private readonly lifeBar = createElement('i');
  private readonly perks = createElement('span', 'pk');
  /** The way to the next ability: a small cell that fills. */
  private nextAbility!: HTMLElement;

  constructor(context: HudContext) {
    this.context = context;
  }

  build() {
    this.gauges = createGauges();
    this.cells = createElement('div', 'cells', {}, ...Object.values(this.gauges).map((gauge) => gauge.root));
    this.lifeText = createElement('span');
    this.nextAbility = createElement('span', 'next-perk', { role: 'img', 'aria-label': t('lineage.nextAbility') });
    this.life = createElement('div', 'life sh', {}, this.lifeText, this.lifeBar, this.perks);
    this.showPerks(this.context.game.perks);
  }

  showPerks(perks: string[]) {
    this.perks.replaceChildren(...perkRow(perks), this.nextAbility);
  }

  flashHealth() {
    flash(this.gauges.health.root);
  }

  cellOf(stock: Stock): HTMLElement {
    return this.gauges[stock].root;
  }

  pulse(stock: Stock) {
    this.cellOf(stock).animate(PULSE, PULSE_MS);
  }

  update(self: SelfState, isInside: boolean) {
    const { energy, health, heat, nectar, pollen, water, resin, jelly } = this.gauges;
    const isBee = self.kind !== Kind.hornet;
    energy.set(self.energy / 100, String(Math.round(self.energy)), self.energy < LOW_ENERGY ? 'low' : '');
    health.set(self.hp / 100, String(Math.ceil(self.hp)), self.hp < LOW_HEALTH ? 'low' : '');
    const { state, color } = heatLook(self.heat);
    heat.set((self.heat - GAUGE_MIN_HEAT) / GAUGE_HEAT_RANGE, `${Math.round(self.heat)}°`, state);
    heat.root.style.setProperty('--k', color);
    // nectar and water share the crop
    const isCropFull = self.nectar + self.water > FULL_LOAD;
    this.setLoad(nectar, self.nectar, self.nectar > MIN_LOAD, isCropFull);
    this.setLoad(pollen, self.pollen, self.pollen > MIN_LOAD, self.pollen > FULL_LOAD);
    this.setLoad(water, self.water, self.water > MIN_LOAD, isCropFull);
    this.setLoad(resin, self.resin, self.resin > MIN_LOAD, self.resin > FULL_LOAD);
    this.setLoad(jelly, self.jelly, isBee && isInside && self.jelly > MIN_JELLY, false);
    this.updateDash(self);
    this.updateSurge();
    this.updateLife(self, isBee);
  }

  private setLoad(gauge: Gauge, load: number, isVisible: boolean, isFull: boolean) {
    const state = isFull ? 'brim' : '';
    gauge.set(load, '', isVisible ? state : 'gone');
  }

  private updateDash(self: SelfState) {
    const { ready, count, level } = dashOf(self, this.context.game.predictor.body.dash);
    let state = '';
    if (!ready) state = 'wait';
    else if (!hasFlag(self, Flag.dash)) state = 'gone';
    this.gauges.dash.set(level, count > 1 ? String(ready) : '', state);
  }

  /** Collected tasks; then the key that takes the drop; then the seconds it lasts. */
  private updateSurge() {
    const { surge: gauge } = this.gauges;
    const { charge, left, isReady } = this.context.game.surge;
    if (left > 0) gauge.set(left / SURGE.seconds, String(Math.ceil(left)), 'ready');
    else if (isReady) gauge.set(1, keycap('surge'), 'ready');
    else gauge.set(charge / SURGE.tasks, `${charge}/${SURGE.tasks}`, charge ? '' : 'gone');
  }

  private updateLife(self: SelfState, isBee: boolean) {
    setText(this.lifeText, isBee ? this.ageText(self) : this.nestText());
    const { lifeDays, nextAbility } = this.context.game;
    this.lifeBar.style.setProperty('--v', clamp(self.age / lifeDays).toFixed(3));
    this.nextAbility.style.setProperty('--v', clamp(nextAbility).toFixed(2));
    setVisible(this.nextAbility, nextAbility < 1);
  }

  private ageText(self: SelfState): string {
    return `${t('status.day', { day: Math.floor(self.age) + 1 })} · ${jobName(jobForAge(self.age))}`;
  }

  private nestText(): string {
    const { colony } = this.context.session;
    return colony?.storey ? t('status.nestLine', { n: colony.storey, juice: colony.nest }) : t('status.nestEmpty');
  }
}
