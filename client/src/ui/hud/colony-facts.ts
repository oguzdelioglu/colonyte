// The figures of the colony in the panel: stores, brood, climate, and whether the honey will last through the winter.
import { calendar } from '../../../../shared/seasons.ts';
import { clamp } from '../../engine/math.ts';
import type { Colony } from '../../game/session.ts';
import { amount, HONEY_GRAMS, kilograms, type MessageKey, POLLEN_GRAMS, percent, t } from '../../i18n/index.ts';
import { createElement } from '../dom.ts';
import { SEASONS } from '../seasons.ts';

/** Values that fill the bars. */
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

type Fact = [label: MessageKey, value: string, level: number, color?: string];

const createFact = ([label, value, level, color]: Fact): HTMLElement =>
  createElement(
    'li',
    '',
    { style: `--v:${clamp(level).toFixed(3)}${color ? `;--k:${color}` : ''}` },
    createElement('span', '', {}, t(label)),
    createElement('b', '', {}, value),
    createElement('i'),
  );

function factsOf(colony: Colony): Fact[] {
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

function createWinterNote(colony: Colony): HTMLElement {
  const missing = colony.pop * WINTER_HONEY_PER_BEE - colony.honey - colony.nectar * NECTAR_TO_HONEY;
  if (missing <= 0) return createElement('p', '', {}, t('status.winterReady'));
  const grams = amount((missing / CELL_LEVELS) * HONEY_GRAMS);
  return createElement('p', 'warn', {}, t('status.winterShort', { grams }));
}

/** `now`: time of the calendar in seconds. */
export function createColonyFacts(colony: Colony, now: number): HTMLElement {
  const { season, left } = calendar(now);
  const nextSeason = t(SEASONS[(Math.floor(season) + 1) % SEASONS.length]!);
  const minutes = Math.max(1, Math.round(left / 60));
  const players = t('status.players', { n: colony.players });
  const bots = t('menu.bots', { n: Math.max(0, colony.bees + colony.hornets - colony.players) });
  return createElement(
    'section',
    'facts',
    { 'aria-label': t('status.colony') },
    createElement(
      'h3',
      '',
      {},
      t('status.colony'),
      createElement('small', '', {}, `${t('status.generation', { n: colony.gen })} · ${players} · ${bots}`),
    ),
    createElement('ul', '', {}, ...factsOf(colony).map(createFact)),
    createElement('p', colony.queen ? '' : 'warn', {}, t(colony.queen ? 'status.queenAlive' : 'status.queenDead')),
    createWinterNote(colony),
    createElement('p', '', {}, t('status.season', { minutes, season: nextSeason })),
  );
}
