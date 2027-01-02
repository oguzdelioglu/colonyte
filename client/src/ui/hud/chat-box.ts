// The chat on the screen. Closed, it shows only what was written just now, and that fades away. Open, it has one tab for
// everything, one for each channel and one for the news, and a line to write in.
import type { Channel, ChatLine, ChatRefusal } from '../../../../shared/chat.ts';
import { MAX_CHAT_LENGTH } from '../../../../shared/chat.ts';
import { Kind } from '../../../../shared/constants.ts';
import { REPORT_HOURS } from '../../../../shared/reports.ts';
import { type MessageKey, t } from '../../i18n/index.ts';
import { createElement, icon, keycap, setVisible, usesKeys, usesPhone, usesTouch } from '../dom.ts';
import { focusOn } from '../focus.ts';
import { mayChat, onPerson } from '../people.ts';
import { onSettings } from '../store.ts';
import { createLine, createNote } from './chat-lines.ts';
import type { HudContext } from './context.ts';

type Tab = 'any' | Channel | 'news';
const TABS: readonly Tab[] = ['any', 'all', 'side', 'party', 'family', 'news'];
/** Where a message goes that is written in each tab. */
const TARGETS: Record<Tab, Channel> = {
  any: 'all',
  all: 'all',
  side: 'side',
  party: 'party',
  family: 'family',
  news: 'all',
};
/** Of these channels nobody is without others to read. */
const CLOSE_CHANNELS: ReadonlySet<ChatLine['ch']> = new Set(['party', 'family']);

/** A line stays this long while the chat is closed (s); the end of it fades. */
const LINE_SECONDS = 11;
const NEWS_SECONDS = 7;
const FADE_SECONDS = 0.7;
const MAX_FEED = 5;
const MAX_FEED_PHONE = 2;
/** Between the lines and what stands above them (px). */
const CLEARANCE = 6;
/** So close to the end the list follows new lines (px). */
const FOLLOW_PIXELS = 40;

const REFUSALS: Record<ChatRefusal, MessageKey> = {
  slow: 'chat.tooFast',
  repeat: 'chat.repeated',
  link: 'chat.noLinks',
  muted: 'chat.muted',
  alone: 'chat.noParty',
  single: 'chat.noFamily',
  rules: 'chat.rulesFirst',
};

export class ChatBox {
  readonly root = createElement('div', 'chat');
  /** The player has finished writing. */
  onClose: () => void = () => {};
  /** The player wants to send something, but has not accepted the rules yet. The words stay in the line. */
  onRules: () => void = () => {};
  private readonly context: HudContext;
  private readonly findUpperParts: () => Element[];
  private readonly feed = createElement('ol', 'ch-feed', { 'aria-live': 'polite' });
  private readonly panel = createElement('section', 'ch-panel');
  private readonly tabs = createElement('div', 'ch-tabs', { role: 'tablist' });
  private readonly log = createElement('ol', 'ch-log', { tabindex: -1 });
  private readonly input = createElement('input', '', {
    type: 'text',
    maxlength: MAX_CHAT_LENGTH,
    autocomplete: 'off',
    enterkeyhint: 'send',
    spellcheck: 'false',
    'data-pad': 'first',
  });
  /** Lines of the closed chat and when they go. */
  private passing: { row: HTMLElement; until: number }[] = [];
  private tab: Tab = 'any';
  private hasToldKey = false;

  /** `findUpperParts` returns what can reach down to the lines of the closed chat. */
  constructor(context: HudContext, findUpperParts: () => Element[]) {
    this.context = context;
    this.findUpperParts = findUpperParts;
    this.root.append(this.feed, this.panel);
    setVisible(this.panel, false);
    this.input.addEventListener('keydown', (event) => this.pressKey(event));
    const { chat } = context.game;
    chat.onLines = (lines, isOld) => this.receive(lines, isOld);
    chat.onGone = (numbers) => this.withdraw(numbers);
    chat.onRefused = (why, minutes, text) => this.explain(why, minutes, text);
    const showOrHide = () => setVisible(this.root, mayChat());
    onSettings(showOrHide);
    onPerson(showOrHide);
    // before the button that opens the chat hears of the same touch
    const closeOutside = ({ target }: PointerEvent) => {
      if (this.isOpen && !this.root.contains(target as Node)) this.close();
    };
    document.addEventListener('pointerdown', closeOutside, true);
    // a keyboard on the glass takes a part of the screen
    window.visualViewport?.addEventListener('resize', () => this.fitScreen());
    window.visualViewport?.addEventListener('scroll', () => this.fitScreen());
  }

  get isOpen() {
    return !this.panel.hidden;
  }

  // ---- parts ----

  /** The language or the keys have changed. */
  rebuild() {
    this.input.setAttribute('aria-label', t('chat.title'));
    const close = createElement('button', 'ch-x', {
      type: 'button',
      tabindex: -1,
      'aria-label': t('league.close'),
      'data-back': true,
      onclick: () => this.close(),
    });
    close.append(icon('close'));
    const send = createElement('button', 'ch-send', {
      type: 'button',
      tabindex: -1,
      'aria-label': t('chat.send'),
      onclick: () => this.send(),
    });
    send.append(icon('send'));
    this.panel.replaceChildren(
      createElement('header', '', {}, this.tabs, close),
      this.log,
      createElement('div', 'ch-write', {}, this.input, send),
      createElement('p', 'ch-help on-keys', {}, t('chat.help')),
    );
    this.showTab(this.tab);
  }

  private tabName(tab: Tab): string {
    const { session } = this.context;
    if (tab === 'any') return t('chat.any');
    if (tab === 'all') return t('chat.all');
    if (tab === 'party') return t('chat.party');
    if (tab === 'family') return t('chat.family');
    if (tab === 'news') return t('chat.news');
    return t(session.kind === Kind.hornet ? 'chat.hornets' : 'chat.bees');
  }

  /** The tabs that there are for this player: without a family there is none for it. */
  private openTabs = () => TABS.filter((tab) => tab !== 'family' || this.context.game.family.now);

  /** Why nobody would read what is written in this tab, or null. */
  private loneliness(tab: Tab): string | null {
    const { party, family } = this.context.game;
    if (tab === 'party' && !party.mates.length) return t('chat.noParty');
    return tab === 'family' && (family.now?.members.length ?? 0) < 2 ? t('chat.noFamily') : null;
  }

  private showTab(wanted: Tab) {
    const tabs = this.openTabs();
    const tab = tabs.includes(wanted) ? wanted : 'any';
    this.tab = tab;
    const { game, session } = this.context;
    this.tabs.replaceChildren(
      ...tabs.map((one) =>
        createElement(
          'button',
          `t-${one}${session.kind === Kind.hornet ? ' hornet' : ''}`,
          {
            type: 'button',
            role: 'tab',
            tabindex: -1,
            'aria-selected': String(one === tab),
            onclick: () => {
              this.context.cue('tap');
              this.showTab(one);
              if (usesKeys()) focusOn(this.input);
            },
          },
          this.tabName(one),
        ),
      ),
    );
    const target = TARGETS[tab];
    this.panel.dataset.to = target === 'side' && session.kind === Kind.hornet ? 'hornets' : target;
    this.input.placeholder = this.loneliness(tab) ?? t('chat.writeTo', { who: this.tabName(target) });
    this.log.replaceChildren(...game.chat.lines.filter((line) => this.belongs(line)).flatMap(this.createRow));
    if (!this.log.childElementCount) this.log.append(createNote(t('chat.empty')));
    this.log.scrollTop = this.log.scrollHeight;
  }

  private get isHornet() {
    return this.context.session.kind === Kind.hornet;
  }
  private belongs = ({ ch }: ChatLine) => this.tab === 'any' || this.tab === ch;
  private createRow = (line: ChatLine): HTMLElement[] => {
    const row = createLine(line, this.isHornet, (element) => this.showActions(line, element));
    return row ? [row] : [];
  };

  // ---- another player ----

  /** What can be done about the player who has written a line. */
  private showActions({ id, key, name, ...line }: ChatLine, row: HTMLElement) {
    const isShown = row.nextElementSibling?.classList.contains('ch-acts');
    for (const other of this.log.querySelectorAll('.ch-acts')) other.remove();
    if (isShown) return;
    const { game, cue } = this.context;
    const { friends, party, chat } = game;
    const action = (label: string, act: () => void, isLast = true) => {
      const onclick = () => {
        cue('tap');
        act();
        if (isLast) actions.remove();
      };
      return createElement('button', '', { type: 'button', tabindex: -1, onclick }, label);
    };
    const relation = friends.list.find((entry) => entry.key === key)?.is;
    const isHere = game.net.remotes.has(id) || friends.list.some((entry) => entry.key === key && entry.id > 0);
    const actions = createElement('li', 'ch-acts');
    if (relation !== 'friend') actions.append(action(t('chat.befriend'), () => friends.add({ key })));
    if (isHere && !party.mateOf(id)) actions.append(action(t('party.invite'), () => party.invite(id)));
    actions.append(
      action(t('chat.report'), () => {
        chat.report({ id, key, name, ...line });
        row.after(createNote(t('chat.reported', { n: REPORT_HOURS })));
      }),
      action(t('party.block'), () => {
        friends.block({ key });
        chat.forget(key);
        this.showTab(this.tab);
      }),
    );
    row.after(actions);
    actions.scrollIntoView({ block: 'nearest' });
  }

  // ---- lines ----

  private receive(lines: ChatLine[], isOld: boolean) {
    if (this.isOpen) {
      if (isOld) this.showTab(this.tab);
      else for (const line of lines) if (this.belongs(line)) this.append(...this.createRow(line));
    }
    if (isOld) {
      this.tellKey();
      return;
    }
    const isPhone = usesPhone();
    for (const line of lines) {
      // on a phone there is only room for what people say
      if (line.ch === 'news' && (isPhone || line.me)) continue;
      const row = createLine(line, this.isHornet);
      if (row) this.pass(row, line.ch === 'news' ? NEWS_SECONDS : LINE_SECONDS);
      if (CLOSE_CHANNELS.has(line.ch) && !line.me && !this.isOpen) this.context.cue('soft');
    }
  }

  /** Lines that were taken back disappear, with the buttons that belong to them. */
  private withdraw(numbers: ReadonlySet<number>) {
    for (const row of this.root.querySelectorAll<HTMLElement>('[data-n]')) {
      if (!numbers.has(Number(row.dataset.n))) continue;
      if (row.nextElementSibling?.classList.contains('ch-acts')) row.nextElementSibling.remove();
      row.remove();
    }
    this.passing = this.passing.filter(({ row }) => row.isConnected);
  }

  private append(...rows: HTMLElement[]) {
    const { log } = this;
    const isAtEnd = log.scrollHeight - log.scrollTop - log.clientHeight < FOLLOW_PIXELS;
    log.append(...rows);
    if (isAtEnd) log.scrollTop = log.scrollHeight;
  }

  private pass(row: HTMLElement, seconds: number) {
    this.passing.push({ row, until: this.context.time + seconds });
    this.feed.append(row);
    while (this.passing.length > (usesPhone() ? MAX_FEED_PHONE : MAX_FEED)) this.passing.shift()!.row.remove();
    this.makeRoom();
  }

  /**
   * The oldest lines of the closed chat go when another part of the display reaches down to them. The last one only
   * steps aside: it is there again as soon as there is room.
   */
  makeRoom() {
    const own = this.feed.getBoundingClientRect();
    if (!own.height) return;
    const edges = this.findUpperParts()
      .map((part) => part.getBoundingClientRect())
      .filter(({ top, left, right }) => top < own.bottom && left < own.right && right > own.left)
      .map(({ bottom }) => bottom + CLEARANCE);
    const edge = Math.max(0, ...edges);
    const isCovered = ({ row }: { row: HTMLElement }) => row.getBoundingClientRect().top < edge;
    while (this.passing.length > 1 && isCovered(this.passing[0]!)) this.passing.shift()!.row.remove();
    const last = this.passing.at(-1);
    last?.row.classList.toggle('aside', isCovered(last));
  }

  /** Once in every visit: how to open the chat. A touch screen has a button for it, a gamepad the pause menu. */
  private tellKey() {
    if (this.hasToldKey || !usesKeys()) return;
    this.hasToldKey = true;
    const row = createNote(t('chat.howTo'));
    row.insertAdjacentHTML('beforeend', keycap('chat'));
    this.pass(row, LINE_SECONDS);
  }

  private explain(why: ChatRefusal, minutes: number, text: string) {
    const note = t(REFUSALS[why] ?? 'app.unknownReason', { n: minutes });
    if (this.isOpen) this.append(createNote(note));
    else this.pass(createNote(note), NEWS_SECONDS);
    // the words are not lost
    if (!this.input.value && why !== 'muted') this.input.value = text;
  }

  // ---- writing ----

  open() {
    if (this.isOpen || !mayChat()) return;
    setVisible(this.panel, true);
    this.root.classList.add('open');
    document.documentElement.classList.add('chat-on');
    this.context.game.chat.setRead(true);
    this.fitScreen();
    this.showTab(this.tab);
    // without a real keyboard the one on the screen only comes when the player chooses the line
    if (usesKeys()) focusOn(this.input);
  }

  close() {
    if (!this.isOpen) return;
    this.input.blur();
    setVisible(this.panel, false);
    this.root.classList.remove('open');
    document.documentElement.classList.remove('chat-on');
    this.context.game.chat.setRead(false);
    this.onClose();
  }

  /** Sends what stands in the line. */
  send() {
    const { chat } = this.context.game;
    const text = this.input.value.trim();
    if (!text) return;
    if (chat.gate !== 'open') {
      this.onRules();
      return;
    }
    this.input.value = '';
    chat.say(TARGETS[this.tab], text);
    this.log.scrollTop = this.log.scrollHeight;
  }

  private pressKey(event: KeyboardEvent) {
    // the keys belong to the text, not to the game
    event.stopPropagation();
    // while a character is being composed, Enter belongs to the composition
    if (event.isComposing || event.repeat) return;
    if (event.key === 'Tab') {
      event.preventDefault();
      const tabs = this.openTabs();
      const step = event.shiftKey ? tabs.length - 1 : 1;
      this.showTab(tabs[(tabs.indexOf(this.tab) + step) % tabs.length]!);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      this.send();
      // with a keyboard or a gamepad the bee flies on at once
      if (!usesTouch()) this.close();
    }
  }

  private fitScreen() {
    const view = window.visualViewport;
    if (!view || !this.isOpen) return;
    this.root.style.setProperty('--vh', `${Math.round(view.height)}px`);
    this.root.style.setProperty('--vt', `${Math.round(view.offsetTop)}px`);
    this.log.scrollTop = this.log.scrollHeight;
  }

  // ---- regular work ----

  /** A new life begins. */
  reset() {
    for (const { row } of this.passing) row.remove();
    this.passing = [];
  }

  update() {
    const { time } = this.context;
    for (const { row, until } of this.passing) row.classList.toggle('fade', time > until - FADE_SECONDS);
    for (const { row, until } of this.passing) if (time > until) row.remove();
    this.passing = this.passing.filter(({ until }) => time <= until);
  }
}
