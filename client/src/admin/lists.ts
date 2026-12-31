// The bans in force, and all accounts with a search: also somebody who has already left can be banned.
import type { AdminAccount, Ban } from '../../../shared/admin.ts';
import { dateAndTime } from '../i18n/index.ts';
import { createElement } from '../ui/dom.ts';
import { createCard, createSureButton } from './card.ts';
import { text } from './texts.ts';

const SEARCH_DELAY_MS = 250;

export class BanList {
  readonly root: HTMLElement;
  private readonly list = createElement('ul', 'entries');
  private readonly onLift: (id: number) => void;

  constructor(onLift: (id: number) => void) {
    this.onLift = onLift;
    this.root = createCard('c-bans', text('bans.title'), this.list);
  }

  update(bans: Ban[]) {
    const rows = bans.map((ban) => {
      const end = ban.until ? text('bans.until', { time: dateAndTime(new Date(ban.until)) }) : text('bans.forGood');
      const what = [ban.hasPlayer && text('bans.player'), ban.hasNetwork && text('bans.network')].filter(Boolean);
      return createElement(
        'li',
        '',
        {},
        createElement(
          'div',
          '',
          {},
          createElement('b', '', {}, ban.name || text('bans.nobody')),
          createElement('small', '', {}, `${what.join(' + ')} · ${end}`),
          ban.reason ? createElement('small', '', {}, ban.reason) : null,
        ),
        createSureButton(text('bans.lift'), text('bans.liftSure'), () => this.onLift(ban.id)),
      );
    });
    this.list.replaceChildren(...(rows.length ? rows : [createElement('li', 'empty', {}, text('bans.empty'))]));
  }
}

export class AccountList {
  readonly root: HTMLElement;
  private readonly list = createElement('ul', 'entries scroll');
  private readonly search = createElement('input', '', {
    type: 'search',
    placeholder: text('accounts.search'),
    'aria-label': text('accounts.search'),
  });
  private readonly onBan: (account: AdminAccount) => void;

  constructor(onSearch: (query: string) => void, onBan: (account: AdminAccount) => void) {
    this.onBan = onBan;
    let timer = 0;
    this.search.addEventListener('input', () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => onSearch(this.query), SEARCH_DELAY_MS);
    });
    this.root = createCard('c-accounts', text('accounts.title'), this.search, this.list);
  }

  get query() {
    return this.search.value.trim();
  }

  update(accounts: AdminAccount[]) {
    const rows = accounts.map((account) => {
      const seen = account.online
        ? text('accounts.online')
        : text('accounts.seen', { time: dateAndTime(new Date(account.seen)) });
      const ban = createElement('button', 'small danger', { type: 'button', onclick: () => this.onBan(account) });
      ban.textContent = text('people.ban');
      const facts = [
        seen,
        text('people.points', { n: account.points }),
        text('people.lives', { n: account.lives + 1 }),
      ];
      return createElement(
        'li',
        '',
        {},
        createElement(
          'div',
          '',
          {},
          createElement('b', '', {}, account.name || text('bans.nobody')),
          createElement('small', '', {}, facts.join(' · ')),
        ),
        account.banned ? createElement('small', 'warn', {}, text('accounts.banned')) : ban,
      );
    });
    this.list.replaceChildren(...(rows.length ? rows : [createElement('li', 'empty', {}, text('accounts.empty'))]));
  }
}
