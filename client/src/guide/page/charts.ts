// Bars and calendars: when flowers bloom, how long a life and a year are.
import {
  AUTUMN_S,
  BEE_DAY_S,
  JOB_AGE,
  JOBS,
  LIFE_DAYS,
  SPRING_S,
  SUMMER_S,
  WINTER_S,
} from '../../../../shared/constants.ts';
import { FLOWERS, type FlowerSpec } from '../../../../shared/world.ts';
import type { Text } from './text.ts';

const SEASONS_IN_YEAR = 4;
/** The most a single flower holds; a full bar in the calendar. */
const FULL_NECTAR = 4.2;
const FULL_POLLEN = 3.4;

/** Bloom of a species as bars. A season that passes the end of the year becomes two of them. */
function bloomBars({ key, bloom: [from, to] }: FlowerSpec): string {
  const bar = (start: number, end: number) => {
    const percent = 100 / SEASONS_IN_YEAR;
    const left = (start * percent).toFixed(1);
    const width = ((end - start) * percent).toFixed(1);
    return `<i class="f-${key}" style="left:${left}%;width:${width}%"></i>`;
  };
  return from > to ? bar(from, SEASONS_IN_YEAR) + bar(0, to) : bar(from, to);
}

export function bloomCalendar({ g, t, game, number, rich }: Text): string {
  const level = (value: number, full: number, className: string) => {
    const share = Math.min(1, value / full).toFixed(2);
    return `<span class="lvl ${className}" style="--v:${share}">${value ? number(value, 1) : g('flowers.none')}</span>`;
  };
  const seasons = [t('seasons.spring'), t('seasons.summer'), t('seasons.autumn'), t('seasons.winter')];
  const head = [
    `<span role="columnheader">${g('flowers.flower')}</span>`,
    `<span class="cal-s" role="columnheader">${seasons.map((season) => `<b>${season}</b>`).join('')}</span>`,
    `<span role="columnheader">${t('status.nectar')}</span>`,
    `<span role="columnheader">${t('status.pollen')}</span>`,
  ];
  const rows = FLOWERS.map((flower) => {
    const name = rich(game.flowers[flower.key as keyof typeof game.flowers]);
    const cells = [
      `<b role="rowheader">${name}</b>`,
      `<span class="cal-b" role="cell">${bloomBars(flower)}</span>`,
      `<span role="cell">${level(flower.nectar, FULL_NECTAR, 'ln')}</span>`,
      `<span role="cell">${level(flower.pollen, FULL_POLLEN, 'lp')}</span>`,
    ];
    return `<div class="cal-r" role="row">${cells.join('')}</div>`;
  });
  return `<div class="cal wide" role="table" aria-label="${g('flowers.calendar')}"><div class="cal-h" role="row">${head.join('')}</div>${rows.join('')}</div>`;
}

export function lifeBar({ g, game, minutes, rich }: Text): string {
  const jobs = JOBS.map((job) => {
    const [from, lastDay] = JOB_AGE[job];
    const to = Math.min(lastDay, LIFE_DAYS);
    const days = g('hive.days', { from, to });
    return `<div class="j-${job}" style="flex-grow:${to - from}"><b>${rich(game.jobs[job])}</b><span>${days}</span><em>${minutes((to - from) * BEE_DAY_S)}</em></div>`;
  });
  return `<div class="life wide">${jobs.join('')}</div>`;
}

export function yearBar({ t, minutes }: Text): string {
  const seasons: [name: string, seconds: number, className: string][] = [
    [t('seasons.winter'), WINTER_S, 'wi'],
    [t('seasons.spring'), SPRING_S, 'sp'],
    [t('seasons.summer'), SUMMER_S, 'su'],
    [t('seasons.autumn'), AUTUMN_S, 'au'],
  ];
  const bars = seasons.map(
    ([name, seconds, className]) =>
      `<div class="${className}" style="flex-grow:${seconds / 60}"><b>${name}</b><span>${minutes(seconds)}</span></div>`,
  );
  return `<div class="life yr wide">${bars.join('')}</div>`;
}
