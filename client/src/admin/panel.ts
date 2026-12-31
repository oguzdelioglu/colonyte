// The page of somebody who has signed in: puts the parts together and hands every message of the server to them.
import type { AdminCommand, AdminMessage, AdminState } from '../../../shared/admin.ts';
import { language, setLanguage } from '../i18n/index.ts';
import { LANGUAGE_CODES, LANGUAGES } from '../i18n/languages.ts';
import { createElement, setText, setVisible } from '../ui/dom.ts';
import { askForBan, type BanTarget } from './ban-dialog.ts';
import { BotForm } from './bot-form.ts';
import { createLogo } from './card.ts';
import { Connection, logOut } from './connection.ts';
import { ServerFacts, Tiles } from './figures.ts';
import { HistoryChart } from './history-chart.ts';
import { JournalList } from './journal.ts';
import { AccountList, BanList } from './lists.ts';
import { LiveMap } from './live-map.ts';
import { People } from './people.ts';
import { text } from './texts.ts';

const NOTE_MS = 3500;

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
  private readonly people = new People(
    ({ id }) => this.send({ t: 'kick', id }),
    ({ id, key, name }, others) => this.ban({ id, key, name, others }),
  );
  private readonly map = new LiveMap();
  private readonly journal = new JournalList();
  private readonly history = new HistoryChart();
  private readonly bans = new BanList((id) => this.send({ t: 'unban', id }));
  private readonly accounts = new AccountList(
    (q) => this.send({ t: 'accounts', q }),
    ({ key, name }) => this.ban({ key, name, others: 0 }),
  );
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
      createElement('div', 'wide', {}, this.people.root, this.history.root, this.accounts.root, this.bans.root),
      createElement('div', 'narrow', {}, this.map.root, this.journal.root, this.bots.root, this.server.root),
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
  }

  private async signOut() {
    this.close();
    await logOut().catch(() => {});
    this.onEnd();
  }

  private send(command: AdminCommand) {
    this.connection.send(command);
  }
  private ban(target: BanTarget) {
    askForBan(target, (command) => this.send(command));
  }

  private showStatus(isLive: boolean) {
    this.status.classList.toggle('on', isLive);
    setText(this.status, text(isLive ? 'top.live' : 'top.lost'));
    if (isLive) this.send({ t: 'accounts', q: this.accounts.query });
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
        // somebody came or left: the list of accounts has changed
        if (message.entry.what !== 'visit') this.send({ t: 'accounts', q: this.accounts.query });
        break;
      case 'history':
        this.tiles.showHistory(message.list);
        this.history.update(message.list);
        break;
      case 'bans':
        this.bans.update(message.list);
        this.send({ t: 'accounts', q: this.accounts.query });
        break;
      case 'accounts':
        if (message.q === this.accounts.query) this.accounts.update(message.list);
        break;
      case 'done':
        this.tell(text(message.ok ? `done.${message.what}` : 'done.failed'), message.ok);
        break;
    }
  }

  private showState(state: AdminState) {
    const players = this.tiles.update(state);
    document.title = `(${players}) COLONYTE Admin`;
    this.people.update(state.people, state.now);
    this.map.update(state.people, state.dots);
    this.bots.update(state.bots.settings);
    this.server.update(state);
  }

  private tell(message: string, isGood: boolean) {
    clearTimeout(this.noteTimer);
    setText(this.note, message);
    this.note.classList.toggle('bad', !isGood);
    setVisible(this.note, true);
    this.noteTimer = window.setTimeout(() => setVisible(this.note, false), NOTE_MS);
  }
}
