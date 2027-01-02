// The page of somebody who has signed in: puts the parts together and hands every message of the server to them.
import type {
  AdminAccount,
  AdminCommand,
  AdminDeed,
  AdminMessage,
  AdminPerson,
  AdminState,
} from '../../../shared/admin.ts';
import { language, setLanguage } from '../i18n/index.ts';
import { LANGUAGE_CODES, LANGUAGES } from '../i18n/languages.ts';
import { createElement, setText, setVisible } from '../ui/dom.ts';
import { AccountList } from './accounts.ts';
import { askForBan, type BanTarget } from './ban-dialog.ts';
import { BanList } from './bans.ts';
import { BotForm } from './bot-form.ts';
import { createLogo } from './card.ts';
import { ChatList } from './chat.ts';
import { Company } from './company.ts';
import { Connection, logOut } from './connection.ts';
import { DetailWindow } from './detail.ts';
import { FamilyList } from './families.ts';
import { ServerFacts, Tiles } from './figures.ts';
import { HistoryChart } from './history-chart.ts';
import { JournalList } from './journal.ts';
import { LiveMap } from './live-map.ts';
import { People } from './people.ts';
import { ReportList } from './reports.ts';
import { type AdminKey, text } from './texts.ts';

const NOTE_MS = 3500;

/** Why something did not work. A name for a family goes through the same filter as in the game. */
const FAILURES: Partial<Record<AdminDeed, AdminKey>> = {
  rename: 'done.badName',
  settle: 'done.settledBefore',
  takename: 'done.noName',
};
/** These change what stands in the list of all players. */
const CHANGES_ACCOUNTS: ReadonlySet<AdminDeed> = new Set(['erase', 'settle', 'takename']);

export function createLanguageButton(): HTMLButtonElement {
  const next = LANGUAGE_CODES[(LANGUAGE_CODES.indexOf(language()) + 1) % LANGUAGE_CODES.length]!;
  return createElement('button', 'quiet', { type: 'button', onclick: () => setLanguage(next) }, LANGUAGES[next].name);
}

export class Panel {
  readonly root: HTMLElement;
  /** The session has ended. */
  onEnd: () => void = () => {};
  private readonly connection = new Connection();
  private readonly status = createElement('span', 'live', { role: 'status' });
  private readonly note = createElement('p', 'toast', { role: 'status', hidden: true });
  private noteTimer = 0;

  private readonly tiles = new Tiles();
  private readonly reports = new ReportList({
    onOpen: (key) => this.open(key),
    onSettle: (id, decision) => this.send({ t: 'settle', id, decision }),
  });
  /** How many players there are, and how many reports wait. */
  private readonly counts = { players: 0, reports: 0 };
  private readonly people = new People({
    onOpen: ({ id, key }) => this.open(key, id),
    onKick: ({ id }) => this.send({ t: 'kick', id }),
    onBan: (person) => this.banPerson(person),
  });
  private readonly map = new LiveMap();
  private readonly journal = new JournalList((key) => this.open(key));
  private readonly chat = new ChatList({
    onOpen: (key) => this.open(key),
    onMute: (key, hours) => this.send({ t: 'mute', key, hours }),
  });
  private readonly history = new HistoryChart();
  private readonly bans = new BanList((id) => this.send({ t: 'unban', id }));
  private readonly accounts = new AccountList({
    onQuery: (query) => this.send({ t: 'accounts', query }),
    onOpen: ({ key }) => this.open(key),
    onBan: (account) => this.banAccount(account),
  });
  private readonly families = new FamilyList({
    onOpen: (key) => this.open(key),
    onSend: (command) => this.send(command),
  });
  private readonly detail = new DetailWindow({
    onRequest: (key) => this.send({ t: 'account', key }),
    onKick: ({ id }) => this.send({ t: 'kick', id }),
    onBan: (person, detail) => {
      if (person) this.banPerson(person);
      else if (detail) this.banAccount(detail.account);
    },
    onLift: (id) => this.send({ t: 'unban', id }),
    onMute: (key, hours) => this.send({ t: 'mute', key, hours }),
    onErase: (key) => this.send({ t: 'erase', key }),
    onTakeName: (key) => this.send({ t: 'takename', key }),
  });
  /** What the server has told last. */
  private state: AdminState | null = null;
  /** Who plays with whom. */
  private company = new Company({ people: [], parties: [] });
  private readonly bots = new BotForm((settings) => this.send({ t: 'bots', settings }));
  private readonly server = new ServerFacts();

  constructor() {
    const leave = createElement('button', 'quiet', { type: 'button', onclick: () => void this.signOut() });
    leave.textContent = text('login.leave');
    const header = createElement('header', '', {}, createLogo(), this.status, createLanguageButton(), leave);
    const main = createElement(
      'div',
      'columns',
      {},
      createElement(
        'div',
        'wide',
        {},
        this.reports.root,
        this.people.root,
        this.accounts.root,
        this.families.root,
        this.history.root,
        this.bans.root,
      ),
      createElement(
        'div',
        'narrow',
        {},
        this.map.root,
        this.accounts.sources.root,
        this.chat.root,
        this.journal.root,
        this.bots.root,
        this.server.root,
      ),
    );
    this.root = createElement('div', 'panel', {}, header, this.tiles.root, main, this.note);
    this.connection.onStatus = (isLive) => this.showStatus(isLive);
    this.connection.onMessage = (message) => this.receive(message);
    this.connection.onEnd = () => this.onEnd();
    this.showStatus(false);
    this.connection.open();
  }

  close() {
    this.connection.close();
    this.detail.close();
  }

  private async signOut() {
    this.close();
    await logOut().catch(() => {});
    this.onEnd();
  }

  private send(command: AdminCommand) {
    this.connection.send(command);
  }
  private open(key: string, id?: number) {
    this.detail.open({ key, id }, this.state?.people ?? [], this.company, this.state?.now ?? Date.now());
  }

  private banPerson(person: AdminPerson) {
    const { id, key, name } = person;
    this.ban({ id, key, name, others: this.company.connectionsFrom(person) - 1, hasNetwork: true });
  }
  /** Somebody who is online is banned like a connection, so that the choices are the same everywhere. */
  private banAccount({ key, name, ip }: AdminAccount) {
    const person = this.company.connectionOf(key);
    if (person) this.banPerson(person);
    else this.ban({ key, name, others: 0, hasNetwork: !!ip });
  }
  private ban(target: BanTarget) {
    askForBan(target, (command) => this.send(command));
  }

  private showStatus(isLive: boolean) {
    this.status.classList.toggle('on', isLive);
    setText(this.status, text(isLive ? 'top.live' : 'top.lost'));
    if (isLive) this.accounts.request();
  }

  private receive(message: AdminMessage) {
    switch (message.t) {
      case 'state':
        this.showState(message);
        break;
      case 'journal':
        this.journal.replace(message.list);
        break;
      case 'news':
        this.journal.add(message.entry);
        break;
      case 'chat':
        this.chat.replace(message.list);
        break;
      case 'said':
        this.chat.add(message.line);
        break;
      case 'history':
        this.tiles.showHistory(message.list);
        this.history.update(message.list);
        break;
      case 'bans':
        this.bans.update(message.list);
        this.accounts.request();
        this.detail.refresh();
        break;
      case 'families':
        this.families.update(message.list, message.count);
        break;
      case 'reports':
        this.reports.update(message.waiting, message.settled);
        this.tiles.showReports(message.count);
        this.counts.reports = message.count;
        this.showTitle();
        break;
      case 'accounts':
        this.accounts.receive(message);
        break;
      case 'account':
        this.detail.receive(message.key, message.detail);
        break;
      case 'done':
        this.tell(text(message.ok ? `done.${message.what}` : (FAILURES[message.what] ?? 'done.failed')), message.ok);
        if (message.ok && CHANGES_ACCOUNTS.has(message.what)) this.accounts.request();
        if (message.ok && message.what === 'erase') this.detail.hide();
        else this.detail.refresh();
        break;
    }
  }

  private showState(state: AdminState) {
    // the server has started anew: this page may be older than what it sends
    if (this.state && state.server.uptime < this.state.server.uptime) location.reload();
    this.state = state;
    const { people, dots, now } = state;
    const company = new Company(state);
    this.company = company;
    this.counts.players = this.tiles.update(state, company);
    this.showTitle();
    this.reports.showTime(now);
    this.people.update(people, company, now);
    this.accounts.update(people, company, now);
    this.detail.update(people, company, now);
    this.map.update(people, dots, company);
    this.bots.update(state.bots.settings);
    this.server.update(state);
  }

  /** The tab tells of reports that wait, also while another one is open. */
  private showTitle() {
    const { players, reports } = this.counts;
    document.title = `(${players}) ${reports ? `⚑ ${reports} · ` : ''}COLONYTE Admin`;
  }

  private tell(message: string, isGood: boolean) {
    clearTimeout(this.noteTimer);
    setText(this.note, message);
    this.note.classList.toggle('bad', !isGood);
    setVisible(this.note, true);
    this.noteTimer = window.setTimeout(() => setVisible(this.note, false), NOTE_MS);
  }
}
