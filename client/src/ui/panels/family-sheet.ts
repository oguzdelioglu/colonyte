// The window of the family. Whoever has none founds one here. A member sees the goal of the week and the others, the
// chronicle, and who can be asked; the head of the family can change name and seal. The game stays visible beside it.
import { Kind } from '../../../../shared/constants.ts';
import {
  cornerCell,
  EMBLEMS,
  FAMILY_ASK_SECONDS,
  FAMILY_SIZE,
  type FamilyNews,
  type FamilyNow,
  type FamilyView,
  familyLevel,
  pointsForFamilyLevel,
  SEAL_COLORS,
} from '../../../../shared/family.ts';
import type { GameClient } from '../../game/game.ts';
import type { Session } from '../../game/session.ts';
import { type MessageKey, t } from '../../i18n/index.ts';
import { createElement, icon } from '../dom.ts';
import { sealColor } from '../family/looks.ts';
import { familyNewsText } from '../family/news.ts';
import { createSeal } from '../family/seal.ts';
import { isChild, isVisitor } from '../people.ts';
import { createChroniclePage } from './family/chronicle-page.ts';
import { createHomePage } from './family/home-page.ts';
import { createInvitePage } from './family/invite-page.ts';
import { type SealDraft, SealForm } from './family/seal-form.ts';
import { inviteSheet } from './invite-sheet.ts';
import {
  actionButton,
  backButton,
  carefulButton,
  closeButton,
  closeSheet,
  leaveSheets,
  type OpenSheet,
  rebuildSheet,
  renew,
  sheet,
} from './sheet.ts';
import { createTabBar, type TabLook } from './tabs.ts';

export type FamilyTab = 'home' | 'chronicle' | 'invite' | 'seal';
const TABS: readonly TabLook<FamilyTab>[] = [
  { name: 'home', icon: 'heart', label: 'family.title' },
  { name: 'chronicle', icon: 'book', label: 'family.chronicle' },
  { name: 'invite', icon: 'befriend', label: 'family.invite' },
  { name: 'seal', icon: 'seal', label: 'family.seal' },
];

/** The window asks the server this often for what it shows. */
const ASK_INTERVAL_MS = 3000;
const REFRESH_MS = 200;
/** So long an invitation is shown as sent. The server says when it was declined. */
const ASKED_MS = FAMILY_ASK_SECONDS * 1000;
/** A member is only taken out by a second press within this time. */
const CONFIRM_MS = 4000;
const MINUTE_MS = 60_000;
/** News after which the last invitation is no longer open. */
const FAILED: ReadonlySet<FamilyNews> = new Set(['declined', 'full', 'busy', 'wait', 'gone', 'closed']);

/** What the player is in the family. The window is another one for each of them. */
type Role = 'none' | 'member' | 'head';
const roleOf = (now: FamilyNow | null): Role => {
  if (!now) return 'none';
  return now.head ? 'head' : 'member';
};

interface FamilySheetOptions {
  tab?: FamilyTab;
  /** An idea for the name of a family that is founded here. */
  name?: string;
  onClose: () => void;
}

/** Why somebody would want to be in a family. */
const GIFTS = [
  ['flag', 'family.hasGoal'],
  ['hex', 'family.hasCorner'],
  ['up', 'family.hasLevel'],
] as const;

const createGifts = () =>
  createElement(
    'ul',
    'fam-gifts',
    {},
    ...GIFTS.map(([symbol, text]) => createElement('li', '', {}, icon(symbol), createElement('span', '', {}, t(text)))),
  );

/** The level, and the way to the next one. */
function createWay({ level }: FamilyNow, view: FamilyView | null): HTMLElement[] {
  const levelText = t('family.level', { level });
  if (!view) return [createElement('p', '', {}, levelText)];
  const next = familyLevel(view.points) + 1;
  const [from, to] = [pointsForFamilyLevel(next - 1), pointsForFamilyLevel(next)];
  const share = (view.points - from) / (to - from);
  return [
    createElement('p', '', {}, `${levelText} · ${t('family.progress', { n: to - view.points, level: next })}`),
    createElement('i', '', { style: `--v:${share.toFixed(3)}` }),
  ];
}

export function familySheet(session: Session, game: GameClient, options: FamilySheetOptions) {
  new FamilyWindow(session, game, options).open();
}

class FamilyWindow {
  private readonly session: Session;
  private readonly game: GameClient;
  private readonly options: FamilySheetOptions;
  private opened: OpenSheet | null = null;
  private tab: FamilyTab;
  private role: Role;
  /** What the fields say: a family to come, or a change of this one. */
  private draft: SealDraft;
  private form: SealForm | null = null;
  /** The family that comes next was founded here. */
  private isFounding = false;
  private head = createElement('header');
  private news = createElement('p');
  private page = createElement('div');
  private foot = createElement('div');
  private leave: HTMLElement | null = null;
  /** What the parts show at the moment, to build them again only after a change. */
  private shown = { head: '', news: '', page: '' };
  private readonly askedAt = new Map<number, number>();
  private lastAsked = 0;
  private lastNews: unknown = null;
  /** The member whose removal waits for the second press, and until when. */
  private leaving = { n: 0, until: 0 };

  constructor(session: Session, game: GameClient, options: FamilySheetOptions) {
    this.session = session;
    this.game = game;
    this.options = options;
    this.tab = options.tab ?? 'home';
    this.role = roleOf(game.family.now);
    this.draft = this.newDraft();
  }

  open() {
    const { family } = this.game;
    family.news = null;
    family.isInView = true;
    const opened = sheet(() => this.build(), this.options.onClose, { className: 'sets kin family dock' });
    this.opened = opened;
    document.documentElement.classList.add('docked');
    opened.dialog.setAttribute('data-page', this.tab);
    this.ask();
    const asking = setInterval(() => this.ask(), ASK_INTERVAL_MS);
    const refreshing = setInterval(() => this.refresh(), REFRESH_MS);
    opened.dialog.addEventListener('close', () => {
      family.isInView = false;
      clearInterval(asking);
      clearInterval(refreshing);
    });
  }

  private ask() {
    const { family } = this.game;
    if (!family.now) return;
    family.open();
    if (this.tab === 'invite') family.askForCandidates();
  }

  /** The family as it is, or an idea for a new one. */
  private newDraft(): SealDraft {
    const { now } = this.game.family;
    if (now) return { name: now.name, emblem: now.emblem, color: now.color };
    return {
      name: this.options.name ?? t('family.ofOne', { name: this.session.name }),
      emblem: Math.floor(Math.random() * EMBLEMS.length),
      color: Math.floor(Math.random() * SEAL_COLORS),
    };
  }

  // ---- parts ----

  private build(): HTMLElement[] {
    const { now } = this.game.family;
    this.head = createElement('header', 'kin-head');
    this.news = createElement('p', 'fam-news', { role: 'status', 'aria-live': 'polite' });
    this.page = createElement('div', 'sbody', now ? { role: 'tabpanel' } : {});
    this.foot = createElement('div', 'sfoot');
    this.leave = carefulButton('family.leave', 'family.leaveSure', () => this.game.family.leave());
    this.leave.setAttribute('data-key', 'leave');
    this.shown = { head: '', news: '', page: '' };
    this.form = !now || this.tab === 'seal' ? new SealForm(this.draft, () => this.fill()) : null;
    const tabs = now ? this.createTabs(now) : null;
    this.fill();
    this.fillFoot();
    return [this.head, ...(tabs ? [tabs] : []), this.news, this.page, this.foot];
  }

  /** A child belongs to the family, but leaves everything else to the grown-ups. */
  private createTabs({ head }: FamilyNow): HTMLElement {
    const open = TABS.filter(({ name }) => (name !== 'seal' || head) && (name !== 'invite' || !isChild()));
    const tabs = createTabBar(open, (tab) => {
      tabs.mark(tab);
      this.showTab(tab);
    });
    tabs.mark(this.tab);
    return tabs.root;
  }

  private showTab(tab: FamilyTab) {
    this.tab = tab;
    this.opened?.dialog.setAttribute('data-page', tab);
    this.draft = this.newDraft();
    this.form = tab === 'seal' ? new SealForm(this.draft, () => this.fill()) : null;
    this.shown.page = '';
    this.ask();
    this.fill();
    this.fillFoot();
    this.page.scrollTop = 0;
  }

  private fillFoot() {
    const back = backButton();
    if (!this.game.family.now)
      renew(this.foot, [actionButton('seal', 'family.foundNow', () => this.found(), 'btn go'), back]);
    else if (this.tab === 'seal')
      renew(this.foot, [actionButton('check', 'family.save', () => this.save(), 'btn go'), back]);
    else renew(this.foot, [back]);
    this.markSave();
  }

  /** There is nothing to save until something has changed. */
  private markSave() {
    const { now } = this.game.family;
    const save = this.foot.querySelector<HTMLButtonElement>('.go');
    if (!save) return;
    const { name, emblem, color } = this.draft;
    const isSame = now?.name === name.trim() && now.emblem === emblem && now.color === color;
    save.disabled = !name.trim() || isSame;
  }

  private fill() {
    const { view, now, news } = this.game.family;
    this.update('head', [this.form && this.draft, now?.name, now?.emblem, now?.color, view?.points], () =>
      renew(this.head, this.createHead()),
    );
    this.update('news', news, () => renew(this.news, news ? [new Text(familyNewsText(news.k, news.by))] : []));
    this.update('page', this.describePage(), () => renew(this.page, this.createPage()));
    this.markSave();
  }

  private update(part: keyof FamilyWindow['shown'], state: unknown, build: () => void) {
    const content = JSON.stringify(state) ?? '';
    if (content === this.shown[part] && content) return;
    this.shown[part] = content;
    build();
  }

  /** The seal and the name, as the fields would have them. */
  private createHead(): HTMLElement[] {
    const { now, view } = this.game.family;
    const { name, emblem, color } = this.form || !now ? this.draft : now;
    const text = createElement(
      'div',
      '',
      {},
      createElement('h2', '', {}, name.trim() || t('family.title')),
      ...(now ? createWay(now, view) : [createElement('p', '', {}, t('family.note'))]),
    );
    return [createSeal({ emblem, color }, now?.level ?? 0), text, closeButton()];
  }

  /** What the open page depends on. The fields keep what the player types, so their page stands still. */
  private describePage(): unknown {
    const { view, candidates } = this.game.family;
    if (this.form) return 'form';
    const minute = Math.floor(Date.now() / MINUTE_MS);
    if (this.tab !== 'invite') return [this.tab, view, minute, this.isLeaving(this.leaving.n)];
    return [view?.list.length, candidates, [...this.askedAt.keys()].filter((id) => this.isAsked(id))];
  }

  private createPage(): (HTMLElement | null)[] {
    const { family, goals } = this.game;
    const { now, view } = family;
    if (this.form) return [...(now ? [] : this.createIntroduction()), ...this.form.parts];
    if (!view) return [];
    switch (this.tab) {
      case 'chronicle':
        return createChroniclePage(view);
      case 'invite':
        return createInvitePage(view, family.candidates, {
          isAsked: (id) => this.isAsked(id),
          ask: (id) => this.invite(id),
          openLink: () => this.openLink(),
        });
      default: {
        const isLast = view.list.length === 1;
        return [
          ...createHomePage(view, goals.secondsLeft, {
            leaving: this.isLeaving(this.leaving.n) ? this.leaving.n : 0,
            remove: view.head ? (n) => this.remove(n) : null,
            showCorner: this.game.self?.kind === Kind.bee ? () => this.showCorner(view) : null,
          }),
          isLast ? createElement('p', 'kin-note', {}, t('family.leaveLast')) : null,
          isChild() ? null : this.leave,
        ];
      }
    }
  }

  private createIntroduction(): HTMLElement[] {
    return [createElement('p', '', {}, t('family.about', { n: FAMILY_SIZE })), createGifts()];
  }

  // ---- what the player does ----

  private found() {
    const { name, emblem, color } = this.draft;
    this.isFounding = true;
    this.game.family.news = null;
    this.game.family.found(name, { emblem, color });
  }

  private save() {
    const { name, emblem, color } = this.draft;
    this.game.family.news = null;
    this.game.family.change(name, { emblem, color });
  }

  private isAsked(id: number): boolean {
    return Date.now() - (this.askedAt.get(id) ?? -ASKED_MS) < ASKED_MS;
  }

  private invite(id: number) {
    this.askedAt.set(id, Date.now());
    this.lastAsked = id;
    this.game.family.invite(id);
    this.fill();
  }

  private isLeaving(n: number): boolean {
    return n > 0 && this.leaving.n === n && Date.now() < this.leaving.until;
  }

  private remove(n: number) {
    if (this.isLeaving(n)) {
      this.leaving = { n: 0, until: 0 };
      this.game.family.remove(n);
    } else this.leaving = { n, until: Date.now() + CONFIRM_MS };
    this.fill();
  }

  private showCorner({ corner, name, color }: FamilyNow) {
    const [x, y, z] = this.game.world.cell(cornerCell(corner)) as [number, number, number];
    this.game.guide.leadToCorner([x, y, z], name, sealColor(color));
    leaveSheets();
  }

  /** The window with the link is another one. This one comes back when it closes. */
  private openLink() {
    inviteSheet(this.session, () => familySheet(this.session, this.game, { ...this.options, tab: 'invite' }));
  }

  // ---- what the server says ----

  private refresh() {
    this.readNews();
    const role = roleOf(this.game.family.now);
    if (role === this.role) this.fill();
    else this.changeRole(role);
  }

  private readNews() {
    const { news } = this.game.family;
    if (news === this.lastNews) return;
    this.lastNews = news;
    if (!news) return;
    if (news.k === 'badName') this.form?.markBad(true);
    if (FAILED.has(news.k)) this.askedAt.delete(this.lastAsked);
  }

  /** The player has come into a family, has left it, or has become its head. */
  private changeRole(role: Role) {
    const wasOutside = this.role === 'none';
    this.role = role;
    if (role === 'none' && isChild()) {
      closeSheet();
      return;
    }
    if (wasOutside) this.tab = this.isFounding ? 'invite' : 'home';
    else if (role !== 'head' && this.tab === 'seal') this.tab = 'home';
    this.isFounding = false;
    this.draft = this.newDraft();
    this.opened?.dialog.setAttribute('data-page', this.tab);
    if (this.opened) rebuildSheet(this.opened);
    this.ask();
  }
}

/** A guest has no family, and a child comes into one with somebody who is grown up. */
export const mayHaveFamily = ({ family }: GameClient): boolean => !isVisitor() && (!isChild() || !!family.now);

/** What the way into the family is called: for a member, and for somebody who has none yet. */
export const familyWayLabel = ({ family }: GameClient): MessageKey => (family.now ? 'family.yours' : 'family.found');
