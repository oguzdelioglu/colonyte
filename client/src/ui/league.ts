// The honey league: podium, details of one player, the other places and the player's own goal; the same for the families;
// and the champions of the past. It stands beside the start screen, and in a window where there is no room for it.
import type { Ranking } from '../../../shared/ranking.ts';
import type { Session } from '../game/session.ts';
import { t } from '../i18n/index.ts';
import { createElement, icon } from './dom.ts';
import { focusOn } from './focus.ts';
import { createChampionLine, createChampions, createYearGoal } from './league/champions.ts';
import { createFamilies, createFamilyPlace, NameReports } from './league/families.ts';
import { createGoal } from './league/goal.ts';
import {
  type BoardName,
  createBoardTabs,
  createDetails,
  createEmptyNote,
  createPodium,
  createRows,
  describeBoard,
  PODIUM,
  timeLeft,
} from './league/parts.ts';
import { isVisitor } from './people.ts';

export class League {
  readonly root = createElement('section', 'league', { 'aria-label': t('league.title') });
  onTap: () => void = () => {};
  private readonly session: Session;
  private readonly reports: NameReports;
  private ranking: Ranking | null = null;
  private board: BoardName = 'week';
  /** Position of the player or the family whose details are shown. */
  private selected = 0;
  private shown = '';

  constructor(session: Session) {
    this.session = session;
    this.reports = new NameReports((id) => session.reportFamily(id));
    this.update();
  }

  /** The session has a new ranking. */
  update() {
    const { ranking } = this.session;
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
    const content = JSON.stringify([ranking && { ...ranking, left }, this.board, this.selected]);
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
    const { ranking, board } = this;
    return createElement(
      'header',
      'lg-head',
      {},
      createElement('h2', '', {}, icon('queen'), t('league.title')),
      createElement('p', '', {}, ranking ? describeBoard(ranking, board) : ' '),
      createBoardTabs(board, (next) => this.choose(next, 0)),
    );
  }

  private choose(board: BoardName, selected: number) {
    if (board === this.board && selected === this.selected) return;
    this.onTap();
    const isStill = board === this.board;
    this.board = board;
    this.selected = selected;
    this.draw(isStill);
  }

  private createBody(): HTMLElement[] {
    const { ranking, board } = this;
    if (board === 'champions') {
      const past = ranking?.past ?? null;
      return [...createChampions(past, ranking?.champion ?? null), ...(past ? [createYearGoal(past)] : [])];
    }
    const shown = ranking?.[board];
    if (!ranking || !shown) return [createPodium([], false, null)];
    this.selected = Math.min(this.selected, Math.max(0, shown.top.length - 1));
    const selection = { index: this.selected, choose: (index: number) => this.choose(board, index) };
    if ('families' in shown) {
      // only an account can report a name, and a guest cannot be in a family
      const reports = this.session.token ? this.reports : null;
      const own = isVisitor() ? [] : [createFamilyPlace(shown.me)];
      return [...createFamilies(shown, selection, reports), ...own];
    }
    const { top, me } = shown;
    const player = top[this.selected];
    return [
      createPodium(top, true, selection),
      ...(board === 'week' && ranking.champion ? [createChampionLine(ranking.champion)] : []),
      player ? createDetails(player) : createEmptyNote(),
      ...(top.length > PODIUM ? [createRows(top, selection)] : []),
      createGoal(me),
    ];
  }
}
