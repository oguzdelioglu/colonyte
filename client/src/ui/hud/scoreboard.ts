// The panel behind Tab: the honey league with the own place, and the figures of the colony. On touch screens it covers
// the picture and can be scrolled. With a captured mouse everything is visible at once, and keys switch the period.
import { Kind } from '../../../../shared/constants.ts';
import type { Period } from '../../../../shared/ranking.ts';
import type { RankTracker } from '../../game/rank-tracker.ts';
import { t } from '../../i18n/index.ts';
import { createElement, icon, keycap, setMarkup, setVisible, usesTouch } from '../dom.ts';
import { createOwnRank } from '../league/own-rank.ts';
import {
  createDetails,
  createEmptyNote,
  createNeighbours,
  createPeriodTabs,
  createPodium,
  createRows,
  PERIODS,
  PODIUM,
  timeLeft,
} from '../league/parts.ts';
import { createColonyFacts } from './colony-facts.ts';
import type { HudContext } from './context.ts';

/** Nothing is chosen. */
const NOBODY = -1;
/** The honey is poured into the cells when they appear. What is drawn again after this time (s) stands still. */
const POURING_SECONDS = 0.1;

export class Scoreboard {
  readonly root = createElement('aside', 'board');
  private readonly context: HudContext;
  private readonly tracker: RankTracker;
  /** Close buttons and tabs were touched. */
  private readonly onTap: () => void;
  private readonly head = createElement('header', 'bd-head');
  private readonly league = createElement('section', 'bd-league league');
  private readonly own = createElement('div', 'bd-own');
  private readonly colony = createElement('div', 'bd-colony');
  private period: Period = 'week';
  private selected = NOBODY;
  /** When the panel was opened or the period was changed. */
  private pouredAt = 0;
  /** What the parts show at the moment, to build them again only after a change. */
  private shown = { head: '', league: '', own: '', colony: '' };

  constructor(context: HudContext, tracker: RankTracker, onTap: () => void) {
    this.context = context;
    this.tracker = tracker;
    this.onTap = onTap;
    this.root.append(this.head, this.own, this.league, this.colony);
    setVisible(this.root, false);
  }

  get isOpen() {
    return !this.root.hidden;
  }

  toggle(open = !this.isOpen) {
    if (open === this.isOpen) return;
    document.documentElement.classList.toggle('panel-on', open);
    setVisible(this.root, open);
    this.context.session.watchRanking(open);
    if (!open) return;
    this.pourAgain();
    this.root.scrollTop = 0;
    this.update();
  }

  private pourAgain() {
    this.selected = NOBODY;
    this.pouredAt = this.context.time;
    this.root.classList.remove('still');
  }

  /** The language or the keys have changed. */
  rebuild() {
    this.shown = { head: '', league: '', own: '', colony: '' };
    this.root.setAttribute('aria-label', t('league.title'));
    this.update();
  }

  /** 0: this week, 1: all time. */
  choosePeriod(index: number) {
    const period = PERIODS[index];
    if (!period || period === this.period) return;
    this.onTap();
    this.period = period;
    this.pourAgain();
    this.update();
  }

  /** Runs whenever the ranking, the colony or the task may have changed. */
  update() {
    if (!this.isOpen) return;
    this.updatePart('head', [timeLeft(this.context.session.ranking?.left ?? 0), this.period, usesTouch()], () =>
      this.head.replaceChildren(...this.createHead()),
    );
    this.updateLeague();
    this.updateOwnRank();
    const { colony } = this.context.session;
    this.updatePart('colony', colony, () => {
      if (colony) this.colony.replaceChildren(createColonyFacts(colony, this.context.game.net.now()));
    });
  }

  private updatePart(part: keyof Scoreboard['shown'], state: unknown, build: () => void) {
    const content = JSON.stringify(state);
    if (content === this.shown[part]) return;
    this.shown[part] = content;
    this.root.classList.toggle('still', this.context.time - this.pouredAt > POURING_SECONDS);
    build();
  }

  private createHead(): HTMLElement[] {
    const { ranking } = this.context.session;
    const isTouch = usesTouch();
    const players = t('league.players', { n: ranking?.all.players ?? 0 });
    const note = this.period === 'week' ? timeLeft(ranking?.left ?? 0) : players;
    const close = createElement('button', 'bd-close', {
      type: 'button',
      tabindex: -1,
      'aria-label': t('league.close'),
      onclick: () => {
        this.onTap();
        this.toggle(false);
      },
    });
    if (isTouch) close.append(icon('close'));
    else setMarkup(close, `${keycap('tab')} ${t('league.close')}`);
    // the digits are not mentioned where nobody has a keyboard
    const digit = (index: number) => (isTouch ? null : createElement('kbd', '', {}, String(index + 1)));
    return [
      createElement('h2', '', {}, icon('queen'), t('league.title')),
      createElement('p', '', {}, ranking ? note : ' '),
      createPeriodTabs(this.period, (period) => this.choosePeriod(PERIODS.indexOf(period)), digit),
      close,
    ];
  }

  private updateLeague() {
    const { ranking } = this.context.session;
    const board = ranking?.[this.period];
    const state = [board && { ...board, me: null }, this.period, this.selected, innerHeight];
    this.updatePart('league', state, () => {
      if (!board) {
        this.league.replaceChildren(createPodium([], false, null));
        return;
      }
      const choose = (index: number) => {
        this.onTap();
        this.selected = index === this.selected ? NOBODY : index;
        this.updateLeague();
      };
      const selection = usesTouch() ? { index: this.selected, choose } : null;
      const { top, near } = board;
      const player = top[this.selected];
      this.league.replaceChildren(
        createPodium(top, true, selection),
        ...(top.length ? [] : [createEmptyNote()]),
        ...(player ? [createDetails(player)] : []),
        ...(top.length > PODIUM ? [createRows(top, selection)] : []),
        ...(near?.length ? [createNeighbours(near)] : []),
      );
      this.dropHiddenRows();
    });
  }

  /** With a captured mouse nothing can be scrolled: the last places give way in a low window. */
  private dropHiddenRows() {
    if (usesTouch()) return;
    const { league } = this;
    const rows = league.querySelector('.lg-rows');
    while (rows?.lastElementChild && league.scrollHeight > league.clientHeight + 1) rows.lastElementChild.remove();
  }

  private updateOwnRank() {
    const { session, game } = this.context;
    const { ranking } = session;
    const me = ranking?.[this.period].me ?? null;
    const state = {
      name: session.name,
      me,
      total: ranking?.all.me?.points ?? 0,
      gains: this.tracker.gains(this.period, me),
      duty: game.guide.duty && { job: game.guide.duty.job, risk: game.guide.duty.risk },
      isHornet: session.kind === Kind.hornet,
    };
    this.updatePart('own', [state, !ranking], () => {
      this.own.replaceChildren(...(ranking ? [createOwnRank(state)] : []));
    });
  }
}
