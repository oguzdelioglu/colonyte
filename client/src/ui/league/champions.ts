// The champions: the best players of last week on the podium, those of the weeks and the years before in a list, and the
// own part in it, which is the race of this year and the trophies.
import { YEAR_S } from '../../../../shared/constants.ts';
import { BOARD_SIZE, endOfWeek, type Standing } from '../../../../shared/ranking.ts';
import {
  BEST_PLACES,
  type Champion,
  CONTESTS,
  type Contest,
  MIN_YEAR_POINTS,
  type Past,
  type PastWeek,
  type PastYear,
  type RunningYear,
  type Trophies,
  type YearFigures,
} from '../../../../shared/results.ts';
import { amount, dateAndTime, dateRange, kilograms, type MessageKey, t } from '../../i18n/index.ts';
import { createElement, icon } from '../dom.ts';
import { createSmallSeal } from '../family/seal.ts';
import { createBadge, tierClass } from './badge.ts';
import { createGoal, describeGoal } from './goal.ts';
import { createMarks, createPodium, honeyCell, honeyLevel } from './parts.ts';

const CONTEST_NAMES: Record<Contest, MessageKey> = { week: 'results.ofWeeks', year: 'results.ofYears' };
const HOUR_S = 3600;
const MINUTE_S = 60;

// ---- the past ----

/** The best three beside each other, each with a crown. */
const createBest = (top: readonly Champion[]) =>
  createElement(
    'ol',
    'lg-best',
    {},
    ...top.map(({ place, name, kind, points, me }) =>
      createElement(
        'li',
        me ? 'mine' : '',
        {},
        createBadge(place),
        createElement('span', 'who', {}, createElement('b', '', {}, name), ...createMarks({ kind })),
        createElement('span', 'pts', {}, amount(points)),
      ),
    ),
  );

/** From Monday to Sunday. */
const datesOfWeek = (week: number) =>
  dateRange(new Date(endOfWeek(week - 1) * 1000), new Date((endOfWeek(week) - 1) * 1000));

function createWeek({ no, top, family }: PastWeek): HTMLElement {
  const best = family
    ? createElement('span', 'fam', {}, createSmallSeal(family), family.name || t('family.hiddenName'))
    : null;
  return createElement(
    'li',
    'lg-past',
    {},
    createElement('p', '', {}, createElement('b', '', {}, datesOfWeek(no)), best),
    createBest(top),
  );
}

function describeYear({ pop, honey, swarms, won, lost, storeys }: YearFigures): string {
  const figures = [
    t('results.bees', { n: pop }),
    t('results.honey', { n: kilograms(honey) }),
    swarms ? t('results.swarms', { n: swarms }) : '',
    won + lost ? t('results.events', { won, n: won + lost }) : '',
    storeys ? t('results.storeys', { n: storeys }) : '',
  ];
  return figures.filter(Boolean).join(' · ');
}

const createYear = ({ no, at, top, figures }: PastYear) =>
  createElement(
    'li',
    'lg-past',
    {},
    createElement(
      'p',
      '',
      {},
      createElement('b', '', {}, t('results.year', { n: no })),
      createElement('span', '', {}, dateAndTime(new Date(at * 1000))),
    ),
    top.length ? createBest(top) : null,
    createElement('small', '', {}, describeYear(figures)),
  );

const createHead = (title: string, note = '') =>
  createElement('li', 'lg-tier', {}, createElement('b', '', {}, title), createElement('span', '', {}, note));

/** The podium of last week, and the weeks and years before it. `champion`: who was the best of last week, if anybody. */
export function createChampions(past: Past | null, champion: Champion | null): HTMLElement[] {
  if (!past) return [createPodium([], false, null)];
  const { weeks, years } = past;
  const last = champion ? weeks[0] : undefined;
  const earlier = weeks.slice(last ? 1 : 0);
  const list = createElement('ul', 'lg-rows lg-pasts');
  if (earlier.length) list.append(createHead(t('results.weeks')), ...earlier.map(createWeek));
  list.append(createHead(t('results.years'), t('results.yearsNote', { n: YEAR_S / HOUR_S })));
  if (years.length) list.append(...years.map(createYear));
  else list.append(createElement('li', 'lg-open', {}, t('results.noYears')));
  return [createPodium(last?.top ?? [], true, null), last ? null : createWaitingCrown(), list].filter(
    (part) => part !== null,
  );
}

const createWaitingCrown = () =>
  createElement(
    'div',
    'lg-info',
    {},
    createElement('p', '', {}, createElement('b', '', {}, t('results.crownWaits'))),
    createElement('small', '', {}, t('results.crownNote')),
  );

/** One line below the board of this week: who wears the crown. */
export const createChampionLine = ({ name }: Champion) =>
  createElement(
    'p',
    'lg-champion',
    {},
    icon('queen'),
    createElement('span', '', {}, t('results.champion')),
    createElement('b', '', {}, name),
  );

// ---- the own part ----

/** Where the player stands in the race of this year. Only the best three are known, so everybody else has to pass the third. */
function standingIn({ me, top }: RunningYear): Standing | null {
  if (!me) return null;
  const rival = me.place === 1 ? top[1] : top[Math.min(me.place - 1, BEST_PLACES) - 1];
  return { ...me, rival: me.place && rival ? { name: rival.name, points: rival.points } : null };
}

const timeLeft = (seconds: number) =>
  t('results.yearLeft', {
    h: Math.floor(seconds / HOUR_S),
    m: Math.floor((seconds % HOUR_S) / MINUTE_S),
  });

function createTrophies(trophies: Trophies): HTMLElement {
  const groups = CONTESTS.filter((contest) => trophies[contest].some(Boolean)).map((contest) => {
    const won = trophies[contest].flatMap((count, index) => (count ? [createBadge(index + 1), String(count)] : []));
    return createElement('span', '', {}, t(CONTEST_NAMES[contest]), ...won);
  });
  return createElement(
    'div',
    'lg-trophies',
    {},
    createElement('b', '', {}, t('results.trophies')),
    ...(groups.length ? groups : [createElement('small', '', {}, t('results.noTrophies'))]),
  );
}

/** The race of this year and the trophies, as the panel in the game shows them. */
export function createOwnYear({ now, trophies }: Past, name: string): HTMLElement {
  const standing = standingIn(now);
  const goal = describeGoal(standing, MIN_YEAR_POINTS);
  const place = standing?.place ?? 0;
  return createElement(
    'section',
    `own-rank ${tierClass(place || BOARD_SIZE + 1)}`,
    { 'aria-label': goal.title },
    honeyCell(place, honeyLevel(goal.share)),
    createElement(
      'div',
      'own-who',
      {},
      createElement('b', '', {}, name),
      createElement('span', '', {}, t('results.yearNow', { n: now.no })),
    ),
    createElement('div', 'own-pts', {}, createElement('b', '', {}, amount(standing?.points ?? 0))),
    createElement(
      'div',
      'own-goal',
      {},
      createElement('b', '', {}, place ? goal.text : goal.title),
      place ? null : createElement('p', '', {}, goal.text),
      createElement('i', '', { style: `--v:${Math.round(goal.share * 100)}%` }),
      createElement('p', '', {}, timeLeft(now.left)),
    ),
    now.top.length
      ? createElement('div', 'own-race', {}, createElement('b', '', {}, t('results.yearTop')), createBest(now.top))
      : null,
    trophies ? createTrophies(trophies) : null,
  );
}

/** The same on the start screen, where there is less room. */
export function createYearGoal({ now, trophies }: Past): HTMLElement {
  const goal = createGoal(standingIn(now), MIN_YEAR_POINTS);
  goal.prepend(createElement('small', '', {}, `${t('results.yearNow', { n: now.no })} · ${timeLeft(now.left)}`));
  if (trophies) goal.append(createTrophies(trophies));
  return goal;
}
