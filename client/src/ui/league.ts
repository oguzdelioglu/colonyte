// The honey league: podium, details of one player, the other places and the player's own goal. It stands beside the
// start screen, and in a window where there is no room for it.
import type { Period, Ranking } from '../../../shared/ranking.ts';
import { t } from '../i18n/index.ts';
import { createElement, icon } from './dom.ts';
import { focusOn } from './focus.ts';
import { createGoal } from './league/goal.ts';
import {
  createDetails,
  createEmptyNote,
  createPeriodTabs,
  createPodium,
  createRows,
  PODIUM,
  timeLeft,
} from './league/parts.ts';

export class League {
  readonly root = createElement('section', 'league', { 'aria-label': t('league.title') });
  onTap: () => void = () => {};
  private ranking: Ranking | null = null;
  private period: Period = 'week';
  /** Position of the player whose details are shown. */
  private selected = 0;
  private shown = '';

  constructor(ranking: Ranking | null) {
    this.update(ranking);
  }

  update(ranking: Ranking | null) {
    // the honey is poured in once, not with every new number
    const isStill = !!this.ranking && !!ranking;
    this.ranking = ranking;
    this.draw(isStill);
  }

  /** still: without pouring in the honey again. */
  private draw(isStill: boolean) {
    const { ranking } = this;
    // the time left alone changes nothing that has to be built again more than once a minute
    const left = timeLeft(ranking?.left ?? 0);
    const content = JSON.stringify([ranking && { ...ranking, left }, this.period, this.selected]);
    if (content === this.shown) return;
    this.shown = content;
    const focused = this.root.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.key
      : undefined;
    const scrolled = this.root.querySelector('.lg-rows')?.scrollTop ?? 0;
    this.root.classList.toggle('still', isStill);
    this.root.replaceChildren(this.createHead(), ...this.createBody());
    if (focused) focusOn(this.root.querySelector<HTMLElement>(`[data-key="${focused}"]`));
    this.root.querySelector('.lg-rows')?.scrollTo(0, scrolled);
  }

  private createHead(): HTMLElement {
    const { ranking, period } = this;
    const players = t('league.players', { n: ranking?.all.players ?? 0 });
    const note = period === 'week' ? timeLeft(ranking?.left ?? 0) : players;
    return createElement(
      'header',
      'lg-head',
      {},
      createElement('h2', '', {}, icon('queen'), t('league.title')),
      createElement('p', '', {}, ranking ? note : ' '),
      createPeriodTabs(period, (next) => this.choose(next, 0)),
    );
  }

  private choose(period: Period, selected: number) {
    if (period === this.period && selected === this.selected) return;
    this.onTap();
    const isStill = period === this.period;
    this.period = period;
    this.selected = selected;
    this.draw(isStill);
  }

  private createBody(): HTMLElement[] {
    const { ranking } = this;
    if (!ranking) return [createPodium([], false, null)];
    const { top, me } = ranking[this.period];
    this.selected = Math.min(this.selected, Math.max(0, top.length - 1));
    const selection = { index: this.selected, choose: (index: number) => this.choose(this.period, index) };
    const player = top[this.selected];
    return [
      createPodium(top, true, selection),
      player ? createDetails(player) : createEmptyNote(),
      ...(top.length > PODIUM ? [createRows(top, selection)] : []),
      createGoal(me),
    ];
  }
}
