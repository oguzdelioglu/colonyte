// All players, also those who are away: filters, a search, and rows that open the details. Whoever is online is shown with
// live values: they come with the state of every second, the list itself only when somebody has come or gone.
import {
  ACCOUNT_SORTS,
  ACCOUNT_STATUSES,
  type AccountQuery,
  type AccountSort,
  type AdminAccount,
  type AdminMessage,
  type AdminPerson,
  type AdminSource,
  MAX_ACCOUNTS_SHOWN,
} from '../../../shared/admin.ts';
import { titleFor } from '../../../shared/ranking.ts';
import { dateAndTime, titleName } from '../i18n/index.ts';
import { createElement, setText, setVisible } from '../ui/dom.ts';
import { sourceName } from './brands.ts';
import { createCard } from './card.ts';
import { ANY_KIND, createSearch, Filter, KIND_OPTIONS } from './filter.ts';
import { kindName, placeOf, showArrival, showOrigin, symbolOf } from './person.ts';
import { SourceList } from './source-list.ts';
import { countryName, duration, text } from './texts.ts';

const ROWS_PER_STEP = 50;
const ANY_SOURCE = 'any';
const SORT_NAMES = { seen: 'filter.bySeen', points: 'filter.byPoints' } as const;

type Accounts = AdminMessage & { t: 'accounts' };

export interface AccountActions {
  onQuery: (query: AccountQuery) => void;
  onOpen: (account: AdminAccount) => void;
  onBan: (account: AdminAccount) => void;
}

class Row {
  readonly root: HTMLElement;
  account: AdminAccount;
  private readonly symbol = createElement('span', 'who-icon');
  private readonly name = createElement('button', 'link', { type: 'button' });
  private readonly about = createElement('small');
  private readonly status = createElement('span', 'status');
  private readonly place = createElement('small');
  private readonly points = createElement('span');
  private readonly title = createElement('small');
  private readonly arrival = createElement('span', 'from');
  private readonly origin = createElement('span', 'from');
  private readonly address = createElement('small');
  private readonly ban: HTMLButtonElement;
  private readonly banned = createElement('small', 'warn', {}, text('accounts.banned'));
  private shownKind = -2;

  constructor(account: AdminAccount, { onOpen, onBan }: AccountActions) {
    this.account = account;
    this.ban = createElement(
      'button',
      'small danger',
      { type: 'button', onclick: () => onBan(this.account) },
      text('people.ban'),
    );
    this.root = createElement(
      'li',
      'person account',
      {
        onclick: ({ target }) => {
          const button = (target as Element).closest('button');
          if (!button || button === this.name) onOpen(this.account);
        },
      },
      createElement('div', 'c-who', {}, this.symbol, createElement('div', '', {}, this.name, this.about)),
      createElement('div', 'c-where', {}, this.status, this.place),
      createElement('div', 'c-points', {}, this.points, this.title),
      createElement('div', 'c-connection', {}, this.arrival, this.origin, this.address),
      createElement('div', 'c-actions', {}, this.banned, this.ban),
    );
  }

  update(person: AdminPerson | undefined, now: number) {
    const { account } = this;
    const isPlaying = !!person && person.state !== 'menu';
    const kind = isPlaying ? person.kind : account.kind;
    const points = isPlaying ? person.points : account.points;
    const lives = isPlaying ? person.lives : account.lives;
    if (this.shownKind !== kind) {
      this.shownKind = kind;
      this.symbol.replaceChildren(symbolOf(kind));
      this.root.dataset.kind = String(kind);
    }
    setText(this.name, (isPlaying && person.name) || account.name || text('bans.nobody'));
    setText(this.about, `${kindName(kind)} · ${text('people.lives', { n: lives + 1 })}`);
    this.status.classList.toggle('on', !!person);
    const away = Math.max(0, (now - account.seen) / 1000);
    setText(this.status, person ? text('accounts.online') : text('accounts.ago', { time: duration(away) }));
    setText(this.place, person ? placeOf(person) : dateAndTime(new Date(account.seen)));
    setText(this.points, text('people.points', { n: points }));
    setText(this.title, titleName(titleFor(points)));
    const from = person ?? account;
    showArrival(this.arrival, from);
    showOrigin(this.origin, from, text('accounts.noVisit'));
    setText(this.address, from.ip);
    setVisible(this.banned, account.banned);
    setVisible(this.ban, !account.banned);
  }
}

export class AccountList {
  readonly root: HTMLElement;
  private readonly rows = new Map<string, Row>();
  private readonly list = createElement('ul', 'people scroll');
  private readonly empty = createElement('p', 'empty', { hidden: true }, text('accounts.empty'));
  private readonly statuses = new Filter(
    text('filter.state'),
    ACCOUNT_STATUSES.map((status) => ({ value: status, label: text(`filter.${status}`) })),
    () => this.changed(),
  );
  private readonly kinds = new Filter(text('filter.kind'), KIND_OPTIONS(), () => this.changed());
  private readonly search = createSearch(text('accounts.search'), () => this.changed());
  private readonly country = createElement('select', '', {
    'aria-label': text('filter.country'),
    onchange: () => this.changed(),
  });
  private readonly source = createElement('select', '', {
    'aria-label': text('source.title'),
    onchange: () => this.changed(),
  });
  /** What the platforms have brought. A press shows their players. */
  readonly sources = new SourceList((source) => this.choose(source));
  private readonly sort = createElement(
    'select',
    '',
    { 'aria-label': text('filter.sort'), onchange: () => this.changed() },
    ...ACCOUNT_SORTS.map((sort) => createElement('option', '', { value: sort }, text(SORT_NAMES[sort]))),
  );
  private readonly more = createElement('button', 'small', { type: 'button', hidden: true }, text('accounts.more'));
  private readonly actions: AccountActions;
  private limit = ROWS_PER_STEP;
  private countries = '';
  private knownSources = '';
  private people = new Map<string, AdminPerson>();
  private online = '';
  private now = Date.now();

  constructor(actions: AccountActions) {
    this.actions = actions;
    this.more.addEventListener('click', () => {
      this.limit = Math.min(MAX_ACCOUNTS_SHOWN, this.limit + ROWS_PER_STEP);
      this.request();
    });
    this.showCountries([]);
    this.showSources([]);
    const columns = (['people.player', 'accounts.status', 'accounts.points', 'people.connection'] as const).map((key) =>
      createElement('span', '', {}, text(key)),
    );
    const head = createElement('div', 'person-head account', { 'aria-hidden': 'true' }, ...columns);
    const filters = createElement(
      'div',
      'filters',
      {},
      this.statuses.root,
      this.kinds.root,
      this.search,
      this.source,
      this.country,
      this.sort,
    );
    this.root = createCard('c-accounts', text('accounts.title'), filters, head, this.list, this.empty, this.more);
  }

  private get query(): AccountQuery {
    return {
      q: this.search.value.trim(),
      status: this.statuses.value,
      kind: this.kinds.value,
      country: this.country.value,
      source: this.source.value,
      sort: this.sort.value as AccountSort,
      limit: this.limit,
    };
  }

  request() {
    this.actions.onQuery(this.query);
  }
  private changed() {
    this.limit = ROWS_PER_STEP;
    this.list.scrollTop = 0;
    this.request();
  }

  /** Only the players of one source, and the list where they are. */
  private choose(source: string) {
    this.source.value = this.source.value === source ? ANY_SOURCE : source;
    this.changed();
    this.root.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** The answer to a request. One that no longer fits the filters is ignored. */
  receive({ query, list, counts, kinds, countries, sources }: Accounts) {
    if (JSON.stringify(query) !== JSON.stringify(this.query)) return;
    this.statuses.showCounts((status) => counts[status]);
    this.kinds.showCounts((kind) => (kind === ANY_KIND ? kinds.reduce((sum, n) => sum + n, 0) : (kinds[kind] ?? 0)));
    this.showCountries(countries);
    this.showSources(sources);
    this.sources.update(sources, query.source);
    const present = new Set<string>();
    list.forEach((account, index) => {
      present.add(account.key);
      let row = this.rows.get(account.key);
      if (!row) {
        row = new Row(account, this.actions);
        this.rows.set(account.key, row);
      }
      row.account = account;
      row.update(this.people.get(account.key), this.now);
      if (this.list.children[index] !== row.root) this.list.insertBefore(row.root, this.list.children[index] ?? null);
    });
    for (const [key, row] of this.rows) {
      if (present.has(key)) continue;
      row.root.remove();
      this.rows.delete(key);
    }
    setVisible(this.empty, !list.length);
    setVisible(this.more, counts[query.status] > list.length && this.limit < MAX_ACCOUNTS_SHOWN);
  }

  /** Every second: live values, and a new list when others are online than before. */
  update(people: AdminPerson[], now: number) {
    this.now = now;
    this.people = new Map();
    for (const person of people) {
      // somebody can have a second page open at the start screen
      if (person.key && (person.state !== 'menu' || !this.people.has(person.key))) this.people.set(person.key, person);
    }
    for (const [key, row] of this.rows) row.update(this.people.get(key), now);
    const online = [...this.people.values()].map(({ key, kind }) => `${key}${kind}`).join();
    if (online === this.online) return;
    this.online = online;
    this.request();
  }

  private showSources(sources: AdminSource[]) {
    const known = sources.map(({ source }) => source);
    if (known.join() === this.knownSources && this.source.options.length) return;
    this.knownSources = known.join();
    const chosen = this.source.value;
    const options = known.map((source) => createElement('option', '', { value: source }, sourceName(source)));
    this.source.replaceChildren(createElement('option', '', { value: ANY_SOURCE }, text('source.any')), ...options);
    this.source.value = known.includes(chosen) ? chosen : ANY_SOURCE;
  }

  private showCountries(countries: string[]) {
    const known = countries.join();
    if (known === this.countries && this.country.options.length) return;
    this.countries = known;
    const chosen = this.country.value;
    const options = countries.map((code) => createElement('option', '', { value: code }, countryName(code)));
    this.country.replaceChildren(createElement('option', '', { value: '' }, text('filter.anyCountry')), ...options);
    this.country.value = countries.includes(chosen) ? chosen : '';
  }
}
