// The own place in the honey league, as the panel in the game shows it: whom to pass next and how, what this visit has
// brought, and the way to the next title.
import {
  BOARD_SIZE,
  lastPlaceOf,
  type Standing,
  TIERS,
  TITLE_POINTS,
  tierIndex,
  tierOf,
  titleFor,
} from '../../../../shared/ranking.ts';
import type { Duty } from '../../game/guide.ts';
import type { Gains } from '../../game/rank-tracker.ts';
import { amount, t, tierName, titleName } from '../../i18n/index.ts';
import { createElement, HEXAGON_PATH, hexSvg, icon } from '../dom.ts';
import { tierClass } from './badge.ts';
import { describeGoal, describeWay } from './goal.ts';
import { honeyCell, honeyLevel } from './parts.ts';

export interface OwnRank {
  name: string;
  /** Where the player stands in the chosen period. */
  me: Standing | null;
  /** All points ever: the title follows them. */
  total: number;
  gains: Gains;
  /** The current task, for the hint how to go on. */
  duty: Pick<Duty, 'job' | 'risk'> | null;
  isHornet: boolean;
}

/** The tier, or the place below all tiers. The number itself stands in the cell. */
function describePlace(place: number): string {
  const tier = tierOf(place);
  return tier ? tierName(tier) : t('league.place', { place });
}

/** How many places are missing to the next tier; '' for the leader. */
function describeNextTier(place: number): string {
  const index = place > BOARD_SIZE ? TIERS.length : tierIndex(place);
  const next = TIERS[index - 1];
  return next ? t('league.toTier', { n: place - lastPlaceOf(index - 1), tier: tierName(next.key) }) : '';
}

export function createOwnRank({ name, me, total, gains, duty, isHornet }: OwnRank): HTMLElement {
  const goal = describeGoal(me);
  const way = describeWay(goal.gap, duty, isHornet);
  return createElement(
    'section',
    `own ${tierClass(me?.place ?? BOARD_SIZE + 1)}`,
    { 'aria-label': goal.title },
    honeyCell(me?.place ?? 0, honeyLevel(goal.share)),
    createElement(
      'div',
      'own-who',
      {},
      createElement('b', '', {}, name),
      createElement('span', '', {}, me?.place ? describePlace(me.place) : titleName(titleFor(total))),
    ),
    createElement(
      'div',
      'own-pts',
      {},
      createElement('b', '', {}, amount(me?.points ?? 0)),
      gains.points ? createElement('span', 'up', {}, t('league.visit', { n: gains.points })) : null,
    ),
    createElement(
      'div',
      'own-goal',
      {},
      createElement('b', '', {}, me?.place ? goal.text : goal.title),
      me?.place ? null : createElement('p', '', {}, goal.text),
      createElement('i', '', { style: `--v:${Math.round(goal.share * 100)}%` }),
      way || gains.places ? createElement('p', '', {}, way, createClimb(gains.places)) : null,
      me?.place && me.place > 1 ? createElement('p', 'nx', {}, describeNextTier(me.place)) : null,
    ),
    createLadder(total),
  );
}

const createClimb = (places: number) =>
  places ? createElement('span', 'up', {}, icon('up'), t('league.visitPlaces', { n: places })) : null;

/** All titles from egg to legend, and how far the next one is. */
function createLadder(total: number): HTMLElement {
  const title = titleFor(total);
  const next = TITLE_POINTS[title + 1];
  const reached = (TITLE_POINTS as readonly number[])[title]!;
  const cells = TITLE_POINTS.map((from, index) => {
    let share = index <= title ? 1 : 0;
    if (index === title + 1) share = (total - reached) / (from - reached);
    const cell = createElement('li', index === title ? 'now' : '', {
      title: `${titleName(index)}: ${t('league.points', { n: from })}`,
      style: `--v:${(share * 100).toFixed(0)}%`,
    });
    cell.innerHTML = hexSvg(`<path class="o" d="${HEXAGON_PATH}"/>`);
    return cell;
  });
  return createElement(
    'div',
    'own-title',
    {},
    createElement('b', '', {}, titleName(title)),
    createElement(
      'span',
      '',
      {},
      next === undefined
        ? t('league.lastTitle')
        : t('league.nextTitle', { n: next - total, title: titleName(title + 1) }),
    ),
    createElement('ol', '', { 'aria-hidden': 'true' }, ...cells),
  );
}
