// The colony: season, time, weather and stores in the corner, and the panel with all figures.
import { calendar, sunDir } from '../../../../shared/seasons.ts';
import { clamp } from '../../engine/math.ts';
import type { Colony } from '../../game/session.ts';
import { amount, HONEY_GRAMS, kilograms, type MessageKey, POLLEN_GRAMS, percent, t } from '../../i18n/index.ts';
import { createElement, type IconName, icon } from '../dom.ts';
import { SEASONS } from '../seasons.ts';
import type { HudContext } from './context.ts';

const WINTER = 3;
/** Height of the sun below which it is night. */
const NIGHT_SUN_HEIGHT = -0.07;
/** Values that fill the bars of the panel. */
const FULL_POPULATION = 6000;
const FULL_HONEY = 45000;
const FULL_POLLEN = 15000;
const FULL_BROOD = 2400;
/** The bar of the temperature begins at 10 °C and is full at 38 °C. */
const BAR_MIN_TEMPERATURE = 10;
const BAR_TEMPERATURE_RANGE = 28;
/** Measured consumption of a winter, in cell levels per bee. */
const WINTER_HONEY_PER_BEE = 5.8;
/** Share of the nectar that becomes honey. */
const NECTAR_TO_HONEY = 0.6;
/** Levels of a full cell. */
const CELL_LEVELS = 15;

type Row = [label: MessageKey, value: string, level: number, color?: string];

function createBar(level: number, color?: string): HTMLElement {
  const bar = createElement('div', 'mb', {}, createElement('i'));
  bar.style.setProperty('--v', String(clamp(level)));
  if (color) bar.style.setProperty('--k', color);
  return bar;
}

/** A line of the panel with a bar that is filled to `level`, 0..1. A negative level has no bar. */
const createRow = ([label, value, level, color]: Row): HTMLElement =>
  createElement(
    'li',
    '',
    {},
    createElement('span', '', {}, t(label)),
    createElement('b', '', {}, value),
    level >= 0 ? createBar(level, color) : null,
  );

function colonyRows(colony: Colony): Row[] {
  const temperature = `${amount(colony.temp, 1)} °C`;
  const temperatureLevel = (colony.temp - BAR_MIN_TEMPERATURE) / BAR_TEMPERATURE_RANGE;
  return [
    ['status.population', amount(colony.pop), colony.pop / FULL_POPULATION],
    ['status.honey', `${kilograms(colony.honey)} kg`, colony.honey / FULL_HONEY],
    ['status.pollen', `${kilograms(colony.pollen, POLLEN_GRAMS)} kg`, colony.pollen / FULL_POLLEN, '#ffd76a'],
    ['status.brood', amount(colony.brood), colony.brood / FULL_BROOD, '#e8dcb8'],
    ['status.hiveTemperature', temperature, temperatureLevel, '#f08a3c'],
    ['status.entranceSeal', percent(colony.gate), colony.gate, '#a3502a'],
  ];
}

function winterNote(colony: Colony): HTMLElement {
  const missing = colony.pop * WINTER_HONEY_PER_BEE - colony.honey - colony.nectar * NECTAR_TO_HONEY;
  if (missing > 0) {
    return createElement(
      'p',
      'warn',
      {},
      t('status.winterShort', { grams: amount((missing / CELL_LEVELS) * HONEY_GRAMS) }),
    );
  }
  return createElement('p', '', {}, t('status.winterReady'));
}

function hardestWorkers(colony: Colony, ownId: number | undefined): HTMLElement[] {
  if (!colony.top.length) return [];
  const own = { style: 'color:var(--pollen);font-weight:600' };
  const rows = colony.top.map((worker) =>
    createElement(
      'li',
      '',
      {},
      createElement('span', '', worker.id === ownId ? own : {}, worker.n),
      createElement('b', '', {}, amount(worker.s)),
    ),
  );
  return [createElement('h3', '', {}, t('status.hardestWorkers')), createElement('ul', 'rows', {}, ...rows)];
}

const twoDigits = (value: number) => String(value).padStart(2, '0');

export class ColonyInfo {
  /** The lines in the corner of the screen. */
  corner!: HTMLElement;
  private readonly context: HudContext;
  private panel: HTMLElement | null = null;

  constructor(context: HudContext) {
    this.context = context;
  }

  build() {
    this.corner = createElement('div', 'colony sh');
  }

  closePanel() {
    if (this.panel) this.togglePanel();
  }

  update(colony: Colony | null) {
    if (!colony) return;
    const { net } = this.context.game;
    const now = calendar(net.epoch ? net.now() : Date.now() / 1000);
    const season = Math.floor(now.season);
    const hours = Math.floor(now.day * 24);
    // Shown in steps of ten minutes.
    const minutes = Math.floor((now.day * 24 - hours) * 6) * 10;
    const stores = `${t('status.bees', { n: colony.pop })} · ${t('status.honeyKg', { n: kilograms(colony.honey) })}`;
    const hornets = colony.hornets
      ? createElement('small', 'hn', {}, t('status.hornets', { n: colony.hornets }))
      : null;
    this.corner.replaceChildren(
      createElement(
        'div',
        '',
        {},
        `${t(SEASONS[season]!)} · ${twoDigits(hours)}:${twoDigits(minutes)}`,
        createElement('small', '', {}, stores),
        hornets,
      ),
      icon(this.weatherIcon(season, now.day)),
    );
    this.fillPanel();
  }

  private weatherIcon(season: number, day: number): IconName {
    const { weather } = this.context.game.scene;
    if (weather.snow > 0.3 || season === WINTER) return 'snow';
    if (weather.rain > 0.15) return 'rain';
    // Taken from the calendar, because the clock of the scene is one frame behind.
    return sunDir(day)[1]! < NIGHT_SUN_HEIGHT ? 'moon' : 'sun';
  }

  togglePanel() {
    document.documentElement.classList.toggle('panel-on', !this.panel);
    if (this.panel) {
      this.panel.remove();
      this.panel = null;
      return;
    }
    this.panel = createElement('aside', 'panel', {
      'aria-label': t('pause.colony'),
      onclick: () => this.togglePanel(),
    });
    this.fillPanel();
    this.context.root.append(this.panel);
  }

  /** Opens the panel again after the HUD was built anew, for example in another language. */
  reopenPanel() {
    if (!this.panel) return;
    this.panel = null;
    this.togglePanel();
  }

  private fillPanel() {
    const { game, session } = this.context;
    const colony = session.colony;
    if (!colony || !this.panel) return;
    const now = calendar(game.net.now());
    const nextSeason = SEASONS[(Math.floor(now.season) + 1) % SEASONS.length]!;
    const minutesLeft = Math.max(1, Math.round(now.left / 60));
    const seasonNote = t('status.season', { minutes: minutesLeft, season: t(nextSeason) });
    this.panel.replaceChildren(
      createElement(
        'h2',
        '',
        {},
        t('pause.colony'),
        createElement('small', '', {}, t('status.generation', { n: colony.gen })),
      ),
      createElement('ul', 'rows', {}, ...colonyRows(colony).map(createRow)),
      createElement('p', colony.queen ? '' : 'warn', {}, t(colony.queen ? 'status.queenAlive' : 'status.queenDead')),
      winterNote(colony),
      ...hardestWorkers(colony, game.net.self?.id),
      createElement(
        'p',
        '',
        { style: 'color:var(--soft);font-size:13.5px' },
        `${t('status.players', { n: colony.players })} · ${seasonNote}`,
      ),
    );
  }
}
