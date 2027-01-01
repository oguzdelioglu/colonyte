// The window of the lineage: its level, and below it pages with the tree of inheritance, the goals of the week, the
// notebook, the album and the look. Every press is a question to the server, whose answer builds the pages anew.
import type { AlbumEntry, LineageView, Side } from '../../../../shared/lineage.ts';
import type { GameClient } from '../../game/game.ts';
import type { Card, Session } from '../../game/session.ts';
import { t } from '../../i18n/index.ts';
import type { Backdrop } from '../backdrop.ts';
import { createCardPicture, savePicture } from '../card-picture.ts';
import { createElement } from '../dom.ts';
import { createLevelCell, measureLevel } from '../lineage/way.ts';
import { createAlbumPage } from './lineage/album-page.ts';
import { createGoalsPage, goalsInUse } from './lineage/goals-page.ts';
import { createLookPage } from './lineage/look-page.ts';
import { createNotebookPage } from './lineage/notebook-page.ts';
import { createTreePage } from './lineage/tree-page.ts';
import { actionButton, backButton, closeButton, type OpenSheet, paragraph, renew, sheet } from './sheet.ts';
import { createTabBar, type TabLook } from './tabs.ts';

export type LineageTab = 'tree' | 'goals' | 'notebook' | 'album' | 'look';
const TABS: readonly TabLook<LineageTab>[] = [
  { name: 'tree', icon: 'lineage', label: 'lineage.tree' },
  { name: 'goals', icon: 'flag', label: 'goals.title' },
  { name: 'notebook', icon: 'book', label: 'lineage.notebook' },
  { name: 'album', icon: 'album', label: 'lineage.album' },
  { name: 'look', icon: 'wing', label: 'lineage.look' },
];

/** What lies behind the window. The running game and the start screen stay visible beside it, the life card does not. */
type Behind = 'game' | 'menu' | 'card';
/** The goals are counted in the game alone. */
const tabsFor = (behind: Behind) => TABS.filter(({ name }) => behind === 'game' || name !== 'goals');
/** How often the page with the goals is compared with what has been done meanwhile. */
const GOALS_REFRESH_MS = 300;
/** Class of the page while the window stands beside the insect of the start screen. */
const BESIDE_PORTRAIT = 'lineage-open';
/** A window that is wider than this share of the page leaves no room beside it. */
const MAX_WIDTH = 0.8;
const MARGIN = 0.02;

interface LineageOptions {
  behind: Behind;
  /** Whose tree is open first. */
  side: Side;
  tab?: LineageTab;
  onClose?: () => void;
}

/** A card of the album on its way to the screen. */
interface OpenLife {
  id: number;
  card: Card | null;
  picture: HTMLCanvasElement | null;
}

/** Level, and the way to the next one. */
function createHead({ points }: LineageView): HTMLElement[] {
  const { level, share, missing } = measureLevel(points);
  return [
    createLevelCell(level, share),
    createElement(
      'div',
      '',
      {},
      createElement('h2', '', {}, t('lineage.titleWithLevel', { level })),
      createElement('p', '', {}, t('lineage.progress', { n: missing, level: level + 1 })),
      createElement('i', '', { style: `--v:${share.toFixed(3)}` }),
    ),
    closeButton(),
  ];
}

export class LineageWindow {
  onCue: (name: 'tap' | 'perk') => void = () => {};
  /** The player looks at the tree of this side: 0 bee, 1 hornet. */
  onSide: (side: Side) => void = () => {};
  onOpen: (behind: Behind) => void = () => {};
  /** Null while the page is still loading. */
  game: GameClient | null = null;
  private readonly session: Session;
  private readonly backdrop: Backdrop;
  private opened: OpenSheet | null = null;
  private behind: Behind = 'game';
  /** The tab stays open for the next time. */
  private tab: LineageTab = 'tree';
  private side: Side = 'bee';
  /** Null until the server has told them. */
  private lives: AlbumEntry[] | null = null;
  private life: OpenLife | null = null;
  private head = createElement('header', 'kin-head');
  private page = createElement('div', 'sbody');
  private foot = createElement('div', 'sfoot');
  /** The level in the head, which pours its honey only once. */
  private shownLevel = -1;
  private shownGoals = '';

  constructor(session: Session, backdrop: Backdrop) {
    this.session = session;
    this.backdrop = backdrop;
    session.watchLineage(() => this.fill());
    session.onAlbum = (lives) => {
      this.lives = lives;
      this.fill();
    };
    session.onLifeCard = (id, card) => void this.showCard(id, card);
  }

  open({ behind, side, tab = this.tab, onClose = () => {} }: LineageOptions) {
    const page = document.documentElement;
    this.behind = behind;
    this.side = side;
    this.tab = tabsFor(behind).some(({ name }) => name === tab) ? tab : 'tree';
    this.lives = null;
    this.life = null;
    this.shownLevel = -1;
    const opened = sheet(() => this.build(), onClose, { className: `sets kin${behind === 'card' ? '' : ' dock'}` });
    this.opened = opened;
    this.onOpen(behind);
    page.classList.toggle('docked', behind === 'game');
    page.classList.toggle(BESIDE_PORTRAIT, behind === 'menu');
    this.backdrop.isWatched = behind === 'menu';
    const refreshing = setInterval(() => this.refreshGoals(), GOALS_REFRESH_MS);
    opened.dialog.addEventListener('close', () => {
      clearInterval(refreshing);
      if (this.opened !== opened) return;
      this.opened = null;
      page.classList.remove(BESIDE_PORTRAIT);
      this.backdrop.isWatched = false;
    });
    this.session.manageLineage({ do: 'open' });
    this.showTab(this.tab);
  }

  /** Where the insect of the start screen has room beside the window, as shares of the width. Null: everywhere. */
  room(): readonly [number, number] | null {
    if (!this.opened || this.behind !== 'menu') return null;
    const { left, width } = this.opened.box.getBoundingClientRect();
    return width < innerWidth * MAX_WIDTH ? [MARGIN, left / innerWidth] : null;
  }

  private build(): HTMLElement[] {
    const tabs = createTabBar(tabsFor(this.behind), (tab) => {
      this.onCue('tap');
      tabs.mark(tab);
      this.showTab(tab);
    });
    tabs.mark(this.tab);
    this.head = createElement('header', 'kin-head');
    this.page = createElement('div', 'sbody', { role: 'tabpanel' });
    this.foot = createElement('div', 'sfoot');
    this.fill();
    return [this.head, tabs.root, this.page, this.foot];
  }

  private showTab(tab: LineageTab) {
    this.tab = tab;
    this.life = null;
    if (tab === 'album') this.session.openAlbum();
    this.opened?.dialog.setAttribute('data-page', tab);
    this.fill();
    this.page.scrollTop = 0;
  }

  /** The bee goes on working while the window is open. */
  private refreshGoals() {
    if (this.tab === 'goals' && this.game && goalsInUse(this.game) !== this.shownGoals) this.fill();
  }

  /** The server has answered, or the player has turned to another page. */
  private fill() {
    const { lineage } = this.session;
    if (!lineage) {
      renew(this.head, [createElement('h2', '', {}, t('lineage.title'))]);
      renew(this.page, [paragraph('lineage.note')]);
    } else {
      this.head.classList.toggle('still', this.shownLevel === lineage.level);
      this.shownLevel = lineage.level;
      renew(this.head, createHead(lineage));
      renew(this.page, this.createPage(lineage));
    }
    renew(this.foot, this.createFoot());
  }

  private createPage(lineage: LineageView): HTMLElement[] {
    const { session, side } = this;
    switch (this.tab) {
      case 'tree':
        return createTreePage(lineage, side, {
          showSide: (next) => {
            this.onCue('tap');
            this.side = next;
            this.onSide(next);
            this.fill();
          },
          grow: (branch) => this.ask('perk', () => session.manageLineage({ do: 'spend', side, branch })),
          spread: () => this.ask('perk', () => session.manageLineage({ do: 'spread', side })),
          takeBack: () => this.ask('tap', () => session.manageLineage({ do: 'reset', side })),
        });
      case 'goals':
        if (!this.game) return [];
        this.shownGoals = goalsInUse(this.game);
        return createGoalsPage(this.game);
      case 'notebook':
        return createNotebookPage(lineage);
      case 'album':
        return this.life ? this.createCard(this.life) : createAlbumPage(this.lives, (id) => this.openLife(id));
      case 'look':
        return createLookPage(
          session.name || (session.peek?.me?.name ?? ''),
          lineage,
          session.isCrowned,
          (place, choice) => this.ask('tap', () => session.manageLineage({ do: 'look', place, choice })),
        );
    }
  }

  private ask(cue: 'tap' | 'perk', request: () => void) {
    this.onCue(cue);
    request();
  }

  private createFoot(): HTMLElement[] {
    const { life } = this;
    if (!life) return [backButton()];
    const back = actionButton('album', 'album.all', () => {
      this.onCue('tap');
      this.showTab('album');
    });
    back.setAttribute('data-back', '');
    const { card, picture } = life;
    if (!card || !picture) return [back];
    const save = () => {
      this.onCue('tap');
      void savePicture(picture, card.name);
    };
    return [back, actionButton('save', 'lifeCard.saveImage', save)];
  }

  // ---- a card of the album ----

  private openLife(id: number) {
    this.onCue('tap');
    this.life = { id, card: null, picture: null };
    this.session.openAlbum(id);
    this.fill();
    this.page.scrollTop = 0;
  }

  private createCard({ picture, card }: OpenLife): HTMLElement[] {
    if (picture) return [picture];
    return card ? [] : [createElement('p', 'kin-wait', { role: 'status' }, '…')];
  }

  private async showCard(id: number, card: Card | null) {
    const { life } = this;
    if (life?.id !== id || !this.opened) return;
    if (!card) {
      renew(this.page, [paragraph('album.missing')]);
      return;
    }
    life.card = card;
    life.picture = await createCardPicture(this.backdrop, card);
    if (this.life === life) this.fill();
  }
}
