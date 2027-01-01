// What the honey league looks like on the start screen and in the game: cells full of honey, the best three, the rows
// below them, and what a player has done.
import {
  BOARD_SIZE,
  lastPlaceOf,
  MIN_POINTS,
  type Neighbour,
  type Period,
  type RankedPlayer,
  type Ranking,
  TIERS,
  tierIndex,
} from '../../../../shared/ranking.ts';
import { amount, deedName, jobName, type MessageKey, t, tierName, titleName } from '../../i18n/index.ts';
import { createElement, HEXAGON_PATH, type IconName, icon } from '../dom.ts';
import { createBadge, tierClass } from './badge.ts';

/** What the league shows: the players of this week or of all time, the families of this week, or who has won before. */
export type BoardName = Period | 'families' | 'champions';
export const BOARDS: readonly BoardName[] = ['week', 'all', 'families', 'champions'];
const BOARD_NAMES: Record<BoardName, MessageKey> = {
  week: 'league.week',
  all: 'league.all',
  families: 'family.league',
  champions: 'results.title',
};
/** Places on the podium. */
export const PODIUM = 3;
const HORNET = 1;
const DEED_ICONS: Record<string, IconName> = {
  duty: 'flag',
  flowers: 'flower',
  feed: 'drop',
  build: 'hex',
  hunt: 'sting',
  rescue: 'heart',
  dance: 'dance',
  nestfood: 'nest',
};
/** Height of the honey in the cell of the leader, and of someone with hardly any points (share of the cell). */
const FULL = 0.86;
const LOW = 0.16;
const CELL_HEIGHT = 60;
/** Honey below this level does not reach the number, which is light then. */
const NUMBER_LEVEL = 0.5;

/** Which player is chosen, by the position on the board, and what happens when another one is chosen. */
export interface Selection {
  index: number;
  choose: (index: number) => void;
}

/** Height of the honey for a share of what the best one has. */
export const honeyLevel = (share: number) => LOW + (FULL - LOW) * Math.min(1, share);

let cellCount = 0;

/** A comb cell with honey up to `level` (0..1) and a place on it. */
export function honeyCell(place: number, level: number): HTMLElement {
  const id = `lgc${cellCount++}`;
  const top = CELL_HEIGHT * (1 - level);
  const cell = createElement('span', `lg-cell${place > 99 ? ' long' : ''}${level < NUMBER_LEVEL ? ' low' : ''}`);
  cell.innerHTML =
    `<svg viewBox="0 0 52 60" aria-hidden="true"><clipPath id="${id}"><path d="${HEXAGON_PATH}"/></clipPath>` +
    `<path class="b" d="${HEXAGON_PATH}"/><g clip-path="url(#${id})">` +
    `<path class="hn" d="M-26 ${top}q6.500-3 13 0t13 0 13 0 13 0 13 0 13 0 13 0V62H-26z"/></g>` +
    `<path class="o" d="${HEXAGON_PATH}"/><text x="26" y="38.500">${place || '–'}</text></svg>`;
  return cell;
}

/** The buttons that switch between the boards. `extra`: something behind the name of a board. */
export function createBoardTabs(
  current: BoardName,
  choose: (board: BoardName) => void,
  extra: (index: number) => Node | null = () => null,
): HTMLElement {
  const tabs = BOARDS.map((board, index) =>
    createElement(
      'button',
      '',
      {
        type: 'button',
        role: 'radio',
        'aria-checked': String(board === current),
        'data-key': board,
        title: t(BOARD_NAMES[board]),
        onclick: () => choose(board),
      },
      // where there is no room for its name the last one has a crown
      board === 'champions' ? icon('queen') : null,
      createElement('span', '', {}, t(BOARD_NAMES[board])),
      extra(index),
    ),
  );
  return createElement('div', 'seg', { role: 'radiogroup', 'aria-label': t('league.period') }, ...tabs);
}

/** A hornet is marked, and so is someone who is in the game right now. */
export function createMarks({ kind, online }: Pick<RankedPlayer, 'kind' | 'online'>): HTMLElement[] {
  const marks: HTMLElement[] = [];
  if (kind === HORNET) {
    const mark = icon('hornet', 'ic hornet');
    mark.title = t('menu.hornet');
    marks.push(mark);
  }
  if (online) marks.push(createElement('i', 'on', { title: t('league.online') }));
  return marks;
}

/** Whoever has a place on a board: a player or a family. */
type Ranked = Pick<RankedPlayer, 'name' | 'points' | 'me'>;

/** A place as a button, or as a plain row where nothing can be chosen. */
export function createEntry(
  className: string,
  index: number,
  { name, points, me }: Ranked,
  parts: (Node | null)[],
  selection: Selection | null,
) {
  const classes = `${className}${me ? ' me' : ''}`;
  if (!selection) return createElement('div', classes, {}, ...parts);
  const label = [t('league.place', { place: index + 1 }), name, t('league.points', { n: points })];
  return createElement(
    'button',
    classes,
    {
      type: 'button',
      'aria-pressed': String(index === selection.index),
      'aria-label': label.join(', '),
      'data-key': `place${index}`,
      onclick: () => selection.choose(index),
    },
    ...parts,
  );
}

/** The cell of somebody on the podium. The honey shows the share of what the best one has. */
const honeyPicture = (place: number, share: number) => honeyCell(place, honeyLevel(share));

/**
 * The best three, each with a `picture`. Places nobody has yet are empty cells, and marked as free once the ranking is
 * `known`.
 */
export function createPodium<Row extends Ranked>(
  top: readonly Row[],
  known: boolean,
  selection: Selection | null,
  picture: (place: number, share: number, row: Row) => HTMLElement = honeyPicture,
): HTMLElement {
  const best = top[0]?.points ?? 1;
  const steps = Array.from({ length: PODIUM }, (_, index) => {
    const row = top[index];
    const parts = [
      index === 0 && row ? icon('queen', 'ic crown') : null,
      row ? picture(index + 1, row.points / best, row) : honeyCell(index + 1, 0),
      createElement('b', '', {}, row?.name ?? (known ? t('league.free') : '')),
      createElement('span', 'pts', {}, row ? amount(row.points) : ''),
    ];
    const className = `lg-step p${index + 1}${row ? '' : ' free'}`;
    const step = row
      ? createEntry(className, index, row, parts, selection)
      : createElement('div', className, {}, ...parts);
    return createElement('li', '', {}, step);
  });
  return createElement('ol', 'lg-podium', { 'aria-label': t('league.podium') }, ...steps);
}

function rowParts(place: number, player: Pick<RankedPlayer, 'name' | 'kind' | 'points' | 'online'>) {
  return [
    createBadge(place, true),
    createElement('b', '', {}, player.name),
    ...createMarks(player),
    createElement('span', 'pts', {}, amount(player.points)),
  ];
}

/** Name and places of a tier, above its rows. */
function createTierHead(index: number): HTMLElement {
  const { key, from } = TIERS[index]!;
  return createElement(
    'li',
    `lg-tier ${tierClass(from)}`,
    {},
    createElement('b', '', {}, tierName(key)),
    createElement('span', '', {}, t('league.range', { from, to: lastPlaceOf(index) })),
  );
}

/**
 * The places below the podium, tier by tier. `limit`: only the places up to this one. The bar behind a row compares the
 * points with those of the leader.
 */
export function createRows(top: RankedPlayer[], selection: Selection | null, limit = BOARD_SIZE): HTMLElement {
  const best = top[0]?.points ?? 1;
  const list = createElement('ul', 'lg-rows');
  let tier = -1;
  for (const [index, player] of top.slice(0, limit).entries()) {
    if (index < PODIUM) continue;
    const place = index + 1;
    if (tierIndex(place) !== tier) {
      tier = tierIndex(place);
      list.append(createTierHead(tier));
    }
    const row = createEntry('lg-row', index, player, rowParts(place, player), selection);
    row.style.setProperty('--v', `${((player.points / best) * 100).toFixed(1)}%`);
    list.append(createElement('li', tierClass(place), {}, row));
  }
  const next = top.length + 1;
  if (next <= Math.min(limit, BOARD_SIZE))
    list.append(createElement('li', 'lg-open', {}, t('league.freePlaces', { from: next, n: BOARD_SIZE - top.length })));
  return list;
}

/** The own place further down, between its neighbours. */
export function createNeighbours(neighbours: Neighbour[]): HTMLElement {
  const rows = neighbours.map((player) =>
    createElement('li', '', {}, createEntry('lg-row', 0, player, rowParts(player.place, player), null)),
  );
  return createElement('ol', 'lg-near', { start: neighbours[0]?.place ?? 1 }, ...rows);
}

// ---- details ----

/** `report`: the button for somebody who finds the name bad. */
export function createDetails(player: RankedPlayer, report: HTMLElement | null): HTMLElement {
  const deeds = Object.entries(player.deeds)
    .filter(([, count]) => count > 0)
    .map(([deed, count]) =>
      createElement(
        'li',
        '',
        {},
        icon(DEED_ICONS[deed] ?? 'star'),
        createElement('b', '', {}, amount(count)),
        createElement('span', '', {}, deedName(deed)),
      ),
    );
  return createElement(
    'div',
    'lg-info',
    { 'aria-live': 'polite' },
    createElement(
      'p',
      '',
      {},
      createElement('b', '', {}, player.me ? `${player.name} (${t('league.you')})` : player.name),
      ...createMarks(player),
      createElement('em', '', {}, titleName(player.title)),
    ),
    createElement(
      'small',
      '',
      {},
      `${jobName(player.job, player.kind === HORNET)} · ${t('league.life', { n: player.lives })}`,
    ),
    deeds.length ? createElement('ul', '', {}, ...deeds) : null,
    player.me ? null : report,
  );
}

export const createEmptyNote = () =>
  createElement(
    'div',
    'lg-info',
    {},
    createElement('p', '', {}, createElement('b', '', {}, t('league.empty'))),
    createElement('small', '', {}, t('league.emptyNote', { n: MIN_POINTS })),
  );

// ---- time ----

const DAY_S = 86400;
const HOUR_S = 3600;

/** Until the race of the week begins anew. */
export function timeLeft(seconds: number): string {
  const hours = Math.floor((seconds % DAY_S) / HOUR_S);
  if (seconds >= DAY_S) return t('league.nextWeekDays', { d: Math.floor(seconds / DAY_S), h: hours });
  return t('league.nextWeekHours', { h: hours, m: Math.floor((seconds % HOUR_S) / 60) });
}

/** The line below the title of the league. */
export function describeBoard({ left, all, champion }: Ranking, board: BoardName): string {
  if (board === 'all') return t('league.players', { n: all.players });
  return board === 'champions' && champion ? t('results.lastWeek') : timeLeft(left);
}
