// The panel behind Tab: the honey league with the own place, the own family or the own trophies, and the figures of the
// colony. On small screens it covers the picture and scrolls as a whole. With a captured mouse the wheel moves the list,
// with a gamepad the right stick, and keys switch the board.
import { Kind } from '../../../../shared/constants.ts';
import type { Board, Period } from '../../../../shared/ranking.ts';
import type { Champion } from '../../../../shared/results.ts';
import { onDevice } from '../../game/device.ts';
import type { RankTracker } from '../../game/rank-tracker.ts';
import { t } from '../../i18n/index.ts';
import { createElement, icon, keycap, rich, setMarkup, setVisible, usesCompact, usesTouch } from '../dom.ts';
import { createChampionLine, createChampions, createOwnYear } from '../league/champions.ts';
import { createFamilies, createOwnFamily } from '../league/families.ts';
import { NameReports } from '../league/name-reports.ts';
import { createOwnRank } from '../league/own-rank.ts';
import {
  BOARDS,
  type BoardName,
  createBoardTabs,
  createDetails,
  createEmptyNote,
  createNeighbours,
  createPodium,
  createRows,
  describeBoard,
  PODIUM,
  type Selection,
  timeLeft,
} from '../league/parts.ts';
import { isVisitor } from '../people.ts';
import { createColonyFacts, createNestFacts } from './colony-facts.ts';
import type { HudContext } from './context.ts';

/** Nothing is chosen. */
const NOBODY = -1;
/** The honey is poured into the cells when they appear. What is drawn again after this time (s) stands still. */
const POURING_SECONDS = 0.1;
/** A panel that scrolls as a whole begins with this many places, so that the colony below them is not far away. */
const SHORT_LIST = 10;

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
  private readonly reports: NameReports;
  private board: BoardName = 'week';
  private selected = NOBODY;
  /** The short list has been opened: all places are shown. */
  private isListComplete = false;
  /** The list has just appeared and still has to move to the own row. */
  private mustFindOwnRow = false;
  /** When the panel was opened or the board was changed. */
  private pouredAt = 0;
  /** What the parts show at the moment, to build them again only after a change. */
  private shown = { head: '', league: '', own: '', colony: '' };

  constructor(context: HudContext, tracker: RankTracker, onTap: () => void) {
    this.context = context;
    this.tracker = tracker;
    this.onTap = onTap;
    this.reports = new NameReports(context.session);
    this.root.append(this.head, this.own, this.league, this.colony);
    setVisible(this.root, false);
    onDevice(() => this.update());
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
    this.isListComplete = false;
    this.mustFindOwnRow = true;
    this.pouredAt = this.context.time;
    this.root.classList.remove('still');
  }

  /** The language or the keys have changed. */
  rebuild() {
    this.shown = { head: '', league: '', own: '', colony: '' };
    this.root.setAttribute('aria-label', t('league.title'));
    this.update();
  }

  /** 0: this week, 1: all time, 2: the families, 3: the champions. */
  chooseBoard(index: number) {
    const board = BOARDS[index];
    if (!board || board === this.board) return;
    this.onTap();
    this.board = board;
    this.pourAgain();
    this.update();
  }

  stepBoard(step: number) {
    this.chooseBoard(BOARDS.indexOf(this.board) + step);
  }

  /** Runs whenever the ranking, the colony or the task may have changed. */
  update() {
    if (!this.isOpen) return;
    this.updatePart('head', [timeLeft(this.context.session.ranking?.left ?? 0), this.board, usesTouch()], () =>
      this.head.replaceChildren(...this.createHead()),
    );
    this.updateLeague();
    if (this.board === 'families') this.updateOwnFamily();
    else if (this.board === 'champions') this.updateOwnYear();
    else this.updateOwnRank(this.board);
    const { colony } = this.context.session;
    this.updatePart('colony', colony, () => {
      if (!colony) return;
      const isHornet = this.context.session.kind === Kind.hornet;
      const facts = createColonyFacts(colony, this.context.game.net.now());
      this.colony.replaceChildren(...(isHornet ? [createNestFacts(colony)] : []), facts);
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
    const close = createElement('button', 'bd-close', {
      type: 'button',
      tabindex: -1,
      'aria-label': t('league.close'),
      onclick: () => {
        this.onTap();
        this.toggle(false);
      },
    });
    if (usesTouch()) close.append(icon('close'));
    else setMarkup(close, `${keycap('closeBoard')} ${t('league.close')}`);
    const cap = (index: number) => {
      const holder = createElement('span', 'bd-cap off-touch');
      holder.innerHTML = keycap(`board${index + 1}`);
      return holder;
    };
    return [
      createElement('h2', '', {}, icon('queen'), t('league.title')),
      createElement('p', '', {}, ranking ? describeBoard(ranking, this.board) : ' '),
      createBoardTabs(this.board, (board) => this.chooseBoard(BOARDS.indexOf(board)), cap),
      close,
    ];
  }

  private updateLeague() {
    const { ranking } = this.context.session;
    if (this.board === 'champions') {
      const { past, champion = null } = ranking ?? {};
      this.updatePart('league', ['champions', past?.weeks, past?.years, champion], () => {
        const scrolled = this.rows?.scrollTop ?? 0;
        this.league.replaceChildren(...createChampions(past ?? null, champion));
        this.placeList(scrolled);
      });
      return;
    }
    const board = ranking?.[this.board];
    const champion = this.board === 'week' ? (ranking?.champion ?? null) : null;
    const device = [usesTouch(), usesCompact()];
    const state = [board && { ...board, me: null }, this.board, champion, this.selected, this.isListComplete, device];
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
      const isShort = usesCompact() && !this.isListComplete && board.top.length > SHORT_LIST;
      const scrolled = this.rows?.scrollTop ?? 0;
      const selection = usesTouch() ? { index: this.selected, choose } : null;
      const limit = isShort ? SHORT_LIST : undefined;
      this.league.replaceChildren(
        ...('families' in board
          ? createFamilies(board, selection, this.reports, limit)
          : this.createPlayers(board, champion, selection, limit)),
        ...(isShort ? [this.createMoreButton(board.top.length)] : []),
        ...('near' in board && board.near?.length ? [createNeighbours(board.near)] : []),
      );
      this.placeList(scrolled);
    });
  }

  private createPlayers(
    { top }: Board,
    champion: Champion | null,
    selection: Selection | null,
    limit?: number,
  ): HTMLElement[] {
    const player = top[this.selected];
    return [
      createPodium(top, true, selection),
      ...(champion ? [createChampionLine(champion)] : []),
      ...(top.length ? [] : [createEmptyNote()]),
      ...(player ? [createDetails(player, this.reports.forPlayer(this.board as Period, player.name))] : []),
      ...(top.length > PODIUM ? [createRows(top, selection, limit)] : []),
    ];
  }

  private get rows() {
    return this.league.querySelector('.lg-rows');
  }

  private createMoreButton(places: number): HTMLElement {
    const onclick = () => {
      this.onTap();
      this.isListComplete = true;
      this.updateLeague();
    };
    return createElement('button', 'btn lg-more', { type: 'button', onclick }, t('league.showAll', { n: places }));
  }

  /** The list opens at the own row. After that it stays where the player has moved it. */
  private placeList(scrolled: number) {
    const { rows } = this;
    if (!rows || usesCompact()) return;
    const own = rows.querySelector<HTMLElement>('.me');
    if (this.mustFindOwnRow && own) rows.scrollTop = own.offsetTop - (rows.clientHeight - own.offsetHeight) / 2;
    else rows.scrollTop = scrolled;
    // the first answer after opening can be the short one, without the own row
    if (own || scrolled) this.mustFindOwnRow = false;
    this.markRest();
    if (rows.scrollHeight <= rows.clientHeight + 1) return;
    const hint = createElement('p', 'lg-hint');
    hint.innerHTML = rich(t('league.scroll'));
    this.league.append(hint);
  }

  /** The list fades out where it goes on. */
  private markRest() {
    const { rows } = this;
    if (!rows) return;
    rows.classList.toggle('more', rows.scrollTop + rows.clientHeight < rows.scrollHeight - 2);
  }

  /** Moves the list, also while the mouse is captured. Returns false when the panel is closed. */
  scroll(pixels: number): boolean {
    const { rows } = this;
    if (!this.isOpen || usesTouch()) return false;
    if (usesCompact()) this.root.scrollTop += pixels;
    else if (rows) {
      rows.scrollTop += pixels;
      this.mustFindOwnRow = false;
      this.markRest();
    }
    return true;
  }

  private updateOwnFamily() {
    const { session, game } = this.context;
    const { ranking } = session;
    const { now } = game.family;
    const me = ranking?.families?.me ?? null;
    // a guest cannot be in a family
    const isShown = !!ranking && !isVisitor();
    this.updatePart('own', ['family', now, me, isShown], () => {
      this.own.replaceChildren(...(isShown ? [createOwnFamily(now, me)] : []));
    });
  }

  private updateOwnYear() {
    const { ranking, name } = this.context.session;
    const past = ranking?.past;
    this.updatePart('own', ['year', name, past?.now, past?.trophies], () => {
      this.own.replaceChildren(...(past ? [createOwnYear(past, name)] : []));
    });
  }

  private updateOwnRank(period: Period) {
    const { session, game } = this.context;
    const { ranking } = session;
    const me = ranking?.[period].me ?? null;
    const state = {
      name: session.name,
      me,
      total: ranking?.all.me?.points ?? 0,
      gains: this.tracker.gains(period, me),
      duty: game.guide.duty && { job: game.guide.duty.job, risk: game.guide.duty.risk },
    };
    this.updatePart('own', [state, !ranking], () => {
      this.own.replaceChildren(...(ranking ? [createOwnRank(state)] : []));
    });
  }
}
