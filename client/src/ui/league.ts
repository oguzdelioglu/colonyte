// The honey league: podium, details of one player, the other places and the player's own goal. It stands beside the
// start screen, and in a window where there is no room for it.
import { MIN_POINTS, type Period, type RankedPlayer, type Ranking, type Standing } from '../../../shared/ranking.ts';
import { amount, deedName, jobName, t, titleName } from '../i18n/index.ts';
import { createElement, type IconName, icon } from './dom.ts';
import { HEXAGON_PATH } from './icons.ts';

const PERIODS: Period[] = ['week', 'all'];
const HORNET = 1;
const PODIUM = 3;
const SHOWN_DEEDS = 3;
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
const DAY_S = 86400;
const HOUR_S = 3600;

let cellCount = 0;

/** A comb cell with honey up to `level`, and the place on it. */
function honeyCell(place: number, level: number): HTMLElement {
  const id = `lgc${cellCount++}`;
  const top = CELL_HEIGHT * (1 - level);
  const cell = createElement('span', 'lg-cell');
  cell.innerHTML =
    `<svg viewBox="0 0 52 60" aria-hidden="true"><clipPath id="${id}"><path d="${HEXAGON_PATH}"/></clipPath>` +
    `<path class="b" d="${HEXAGON_PATH}"/><g clip-path="url(#${id})">` +
    `<path class="hn" d="M-26 ${top}q6.500-3 13 0t13 0 13 0 13 0 13 0 13 0 13 0V62H-26z"/></g>` +
    `<path class="o" d="${HEXAGON_PATH}"/><text x="26" y="38.500">${place}</text></svg>`;
  return cell;
}

export class League {
  readonly root = createElement('section', 'league', { 'aria-label': t('league.title') });
  onTap: () => void = () => {};
  private ranking: Ranking | null = null;
  private period: Period = 'week';
  /** Place of the player whose details are shown, counted from 0. */
  private selected = 0;
  private shown = '';

  constructor(ranking: Ranking | null) {
    this.update(ranking);
  }

  update(ranking: Ranking | null) {
    this.ranking = ranking;
    this.draw();
  }

  private draw() {
    const { ranking } = this;
    // the time left alone changes nothing that has to be built again more than once a minute
    const content = JSON.stringify([ranking && { ...ranking, left: this.timeLeft() }, this.period, this.selected]);
    if (content === this.shown) return;
    this.shown = content;
    const focused = this.root.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.key
      : undefined;
    const scrolled = this.root.querySelector('.lg-rows')?.scrollTop ?? 0;
    this.root.replaceChildren(this.createHead(), ...this.createBody());
    if (focused) this.root.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus({ preventScroll: true });
    this.root.querySelector('.lg-rows')?.scrollTo(0, scrolled);
  }

  private timeLeft(): string {
    const left = this.ranking?.left ?? 0;
    const hours = Math.floor((left % DAY_S) / HOUR_S);
    if (left >= DAY_S) return t('league.nextWeekDays', { d: Math.floor(left / DAY_S), h: hours });
    return t('league.nextWeekHours', { h: hours, m: Math.floor((left % HOUR_S) / 60) });
  }

  private createHead(): HTMLElement {
    const { ranking, period } = this;
    const players = ranking?.all.players ?? 0;
    const note = period === 'week' ? this.timeLeft() : t('league.players', { n: players });
    const tabs = PERIODS.map((name) =>
      createElement(
        'button',
        '',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(name === period),
          'data-key': name,
          onclick: () => this.choose(name, 0),
        },
        t(`league.${name}`),
      ),
    );
    return createElement(
      'header',
      'lg-head',
      {},
      createElement('h2', '', {}, icon('queen'), t('league.title')),
      createElement('p', '', {}, ranking ? note : ' '),
      createElement('div', 'seg', { role: 'radiogroup', 'aria-label': t('league.period') }, ...tabs),
    );
  }

  private choose(period: Period, selected: number) {
    if (period === this.period && selected === this.selected) return;
    this.onTap();
    this.period = period;
    this.selected = selected;
    this.draw();
  }

  private createBody(): HTMLElement[] {
    const { ranking } = this;
    if (!ranking) return [this.createPodium([])];
    const { top, me } = ranking[this.period];
    this.selected = Math.min(this.selected, Math.max(0, top.length - 1));
    const player = top[this.selected];
    return [
      this.createPodium(top),
      player ? this.createDetails(player) : createEmptyNote(),
      ...(top.length > PODIUM ? [this.createRows(top)] : []),
      createGoal(me),
    ];
  }

  // ---- places ----

  private createPodium(top: RankedPlayer[]): HTMLElement {
    const best = top[0]?.points ?? 1;
    const steps = Array.from({ length: PODIUM }, (_, index) => {
      const player = top[index];
      const level = player ? LOW + (FULL - LOW) * (player.points / best) : 0;
      const parts = [
        index === 0 && player ? icon('queen', 'ic crown') : null,
        honeyCell(index + 1, level),
        createElement('b', '', {}, player?.name ?? (this.ranking ? t('league.free') : '')),
        createElement('span', 'pts', {}, player ? amount(player.points) : ''),
      ];
      const className = `lg-step p${index + 1}${player ? '' : ' free'}`;
      if (!player) return createElement('li', '', {}, createElement('div', className, {}, ...parts));
      return createElement('li', '', {}, this.createPlayerButton(className, index, player, parts));
    });
    return createElement('ol', 'lg-podium', { 'aria-label': t('league.podium') }, ...steps);
  }

  private createRows(top: RankedPlayer[]): HTMLElement {
    const rows = top.slice(PODIUM).map((player, index) => {
      const place = index + PODIUM;
      const parts = [
        createElement('span', 'no', {}, String(place + 1)),
        createElement('b', '', {}, player.name),
        ...createMarks(player),
        createElement('span', 'pts', {}, amount(player.points)),
      ];
      return createElement('li', '', {}, this.createPlayerButton('lg-row', place, player, parts));
    });
    return createElement('ol', 'lg-rows', { start: PODIUM + 1 }, ...rows);
  }

  private createPlayerButton(className: string, index: number, player: RankedPlayer, parts: (Node | null)[]) {
    const label = [t('league.place', { place: index + 1 }), player.name, t('league.points', { n: player.points })];
    return createElement(
      'button',
      `${className}${player.me ? ' me' : ''}`,
      {
        type: 'button',
        'aria-pressed': String(index === this.selected),
        'aria-label': label.join(', '),
        'data-key': `place${index}`,
        onclick: () => this.choose(this.period, index),
      },
      ...parts,
    );
  }

  // ---- details ----

  private createDetails(player: RankedPlayer): HTMLElement {
    const deeds = Object.entries(player.deeds)
      .filter(([, count]) => count > 0)
      .sort(([a, x], [b, y]) => Number(b === 'duty') - Number(a === 'duty') || y - x)
      .slice(0, SHOWN_DEEDS)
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
      createElement('small', '', {}, `${jobName(player.job)} · ${t('league.life', { n: player.lives })}`),
      deeds.length ? createElement('ul', '', {}, ...deeds) : null,
    );
  }
}

/** A hornet is marked, and so is someone who is in the game right now. */
function createMarks(player: RankedPlayer): HTMLElement[] {
  const marks: HTMLElement[] = [];
  if (player.kind === HORNET) {
    const mark = icon('hornet', 'ic hornet');
    mark.title = t('menu.hornet');
    marks.push(mark);
  }
  if (player.online) marks.push(createElement('i', 'on', { title: t('league.online') }));
  return marks;
}

const createEmptyNote = () =>
  createElement(
    'div',
    'lg-info',
    {},
    createElement('p', '', {}, createElement('b', '', {}, t('league.empty'))),
    createElement('small', '', {}, t('league.emptyNote', { n: MIN_POINTS })),
  );

// ---- the own goal ----

function describeGoal(me: Standing | null): { title: string; text: string; share: number } {
  if (!me?.points) return { title: t('league.invite'), text: t('league.inviteNote', { n: MIN_POINTS }), share: 0 };
  const { place, points, rival } = me;
  if (!place) {
    const text = t('league.enter', { n: MIN_POINTS - points });
    return { title: t('league.notYet'), text, share: points / MIN_POINTS };
  }
  const title = t('league.yourPlace', { place });
  if (!rival) return { title, text: t('league.alone'), share: 1 };
  const { name } = rival;
  if (place === 1) return { title, text: t('league.lead', { name, n: points - rival.points }), share: 1 };
  return { title, text: t('league.pass', { name, n: rival.points - points + 1 }), share: points / rival.points };
}

function createGoal(me: Standing | null): HTMLElement {
  const { title, text, share } = describeGoal(me);
  const goal = createElement(
    'div',
    'lg-goal',
    {},
    createElement('b', '', {}, title),
    createElement('span', '', {}, text),
  );
  if (me?.points) {
    goal.prepend(createElement('span', 'pts', {}, amount(me.points)));
    goal.append(createElement('i', '', { style: `--v:${Math.round(share * 100)}%` }));
  }
  return goal;
}
