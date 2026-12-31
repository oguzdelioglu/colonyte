// Everyone who is connected: players first, then those who look at the start screen. A row stays the same element as long
// as the connection lasts, so that its buttons can be used while the values change.

import type { AdminPerson } from '../../../shared/admin.ts';
import { createElement, setText, setVisible } from '../ui/dom.ts';
import { sourceName } from './brands.ts';
import { createCard } from './card.ts';
import { ANY_KIND, createSearch, Filter, KIND_OPTIONS } from './filter.ts';
import { placeOf, showArrival, showMeter, showOrigin, symbolOf } from './person.ts';
import { countryName, duration, text } from './texts.ts';

/** From this many seconds without a sign of life on it is shown. */
const IDLE_SECONDS = 45;
const SLOW_PING_MS = 180;

const STATES = ['all', 'playing', 'menu'] as const;
type StateFilter = (typeof STATES)[number];
/** Whoever reads the life card is still in the game. */
const stateOf = ({ state }: AdminPerson): StateFilter => (state === 'menu' ? 'menu' : 'playing');

export interface PeopleActions {
  onOpen: (person: AdminPerson) => void;
  onKick: (person: AdminPerson) => void;
  onBan: (person: AdminPerson) => void;
}

class Row {
  readonly root: HTMLElement;
  person: AdminPerson;
  private readonly symbol = createElement('span', 'who-icon');
  private readonly name = createElement('button', 'link', { type: 'button' });
  private readonly about = createElement('small');
  private readonly place = createElement('span');
  private readonly idle = createElement('small', 'warn');
  private readonly health = createElement('i', 'meter');
  private readonly energy = createElement('i', 'meter energy');
  private readonly condition: HTMLElement;
  private readonly arrival = createElement('span', 'from');
  private readonly device = createElement('span', 'from');
  private readonly network = createElement('small');
  private readonly ping = createElement('small');
  private readonly since = createElement('span');
  private readonly kick: HTMLButtonElement;
  private shownKind = -2;

  constructor(person: AdminPerson, { onOpen, onKick, onBan }: PeopleActions) {
    this.person = person;
    this.kick = createElement('button', 'small', { type: 'button', onclick: () => onKick(this.person) });
    this.kick.textContent = text('people.kick');
    const ban = createElement('button', 'small danger', { type: 'button', onclick: () => onBan(this.person) });
    ban.textContent = text('people.ban');
    this.condition = createElement('div', 'c-condition', {}, this.health, this.energy);
    this.root = createElement(
      'li',
      'person fresh',
      {
        // the whole row can be pressed; its other buttons have work of their own
        onclick: ({ target }) => {
          const button = (target as Element).closest('button');
          if (!button || button === this.name) onOpen(this.person);
        },
      },
      createElement('div', 'c-who', {}, this.symbol, createElement('div', '', {}, this.name, this.about)),
      createElement('div', 'c-where', {}, this.place, this.idle),
      this.condition,
      createElement('div', 'c-connection', {}, this.arrival, this.device, this.network),
      createElement('div', 'c-since', {}, this.since, this.ping),
      createElement('div', 'c-actions', {}, this.kick, ban),
    );
  }

  update(person: AdminPerson, now: number, connections: number) {
    this.person = person;
    const isInGame = person.state !== 'menu';
    if (this.shownKind !== person.kind) {
      this.shownKind = person.kind;
      this.symbol.replaceChildren(symbolOf(person.kind));
      this.root.dataset.kind = String(person.kind);
    }
    setText(this.name, person.name || text('people.menu'));
    const facts = [
      text('people.day', { n: Math.floor(person.age) + 1 }),
      text('people.lives', { n: person.lives + 1 }),
      text('people.points', { n: person.points }),
    ];
    setText(this.about, isInGame ? facts.join(' · ') : '');
    setText(this.place, person.name ? placeOf(person) : '');
    setText(this.idle, person.idle > IDLE_SECONDS ? text('people.idle', { time: duration(person.idle) }) : '');
    setVisible(this.condition, person.state === 'playing');
    showMeter(this.health, text('people.health'), person.hp);
    showMeter(this.energy, text('people.energy'), person.energy);
    showArrival(this.arrival, person);
    showOrigin(this.device, person, text('people.unknown'));
    const others = connections > 1 ? ` · ${text('people.shared', { n: connections })}` : '';
    setText(this.network, `${person.ip} · ${person.lang.toUpperCase()}${others}`);
    setText(this.since, duration((now - person.since) / 1000));
    setText(this.ping, `${person.ping} ms`);
    this.ping.classList.toggle('warn', person.ping > SLOW_PING_MS);
    setVisible(this.kick, isInGame);
  }
}

export class People {
  readonly root: HTMLElement;
  private readonly rows = new Map<number, Row>();
  private readonly list = createElement('ul', 'people');
  private readonly empty = createElement('p', 'empty', {}, text('people.empty'));
  private readonly states = new Filter(
    text('filter.state'),
    STATES.map((state) => ({ value: state, label: text(`filter.${state}`) })),
    () => this.show(),
  );
  private readonly kinds = new Filter(text('filter.kind'), KIND_OPTIONS(), () => this.show());
  private readonly search = createSearch(text('people.search'), () => this.show());
  private readonly actions: PeopleActions;
  private connections = new Map<string, number>();
  private people: AdminPerson[] = [];
  private now = 0;

  constructor(actions: PeopleActions) {
    this.actions = actions;
    const columns = (['player', 'where', 'condition', 'connection', 'since'] as const).map((name) =>
      createElement('span', '', {}, text(`people.${name}`)),
    );
    const head = createElement('div', 'person-head', { 'aria-hidden': 'true' }, ...columns, createElement('span'));
    const filters = createElement('div', 'filters', {}, this.states.root, this.kinds.root, this.search);
    this.root = createCard('c-people', text('people.title'), filters, head, this.list, this.empty);
  }

  update(people: AdminPerson[], now: number) {
    this.people = people;
    this.now = now;
    this.show();
  }

  /** How many connections come from the network of this person, without the own one. */
  othersIn({ networkKey }: AdminPerson): number {
    return Math.max(0, (this.connections.get(networkKey) ?? 1) - 1);
  }

  private isWanted(person: AdminPerson): boolean {
    const wanted = this.search.value.trim().toLowerCase();
    const { name, ip, country, device, source, referrer, campaign } = person;
    const words = [name, ip, countryName(country), device, sourceName(source), referrer, campaign];
    return !wanted || words.join('\n').toLowerCase().includes(wanted);
  }

  private show() {
    const { people, now } = this;
    const found = people.filter((person) => this.isWanted(person));
    const ofState = found.filter((person) => this.states.fits(stateOf(person)));
    const ofKind = found.filter(({ kind }) => this.kinds.fits(kind));
    this.states.showCounts((state) => ofKind.filter((one) => state === 'all' || stateOf(one) === state).length);
    this.kinds.showCounts((kind) => ofState.filter((one) => kind === ANY_KIND || one.kind === kind).length);
    const shown = ofState.filter(({ kind }) => this.kinds.fits(kind));
    this.connections = new Map();
    for (const { networkKey } of people) this.connections.set(networkKey, (this.connections.get(networkKey) ?? 0) + 1);
    const sorted = [...shown].sort(
      (a, b) => Number(a.state === 'menu') - Number(b.state === 'menu') || b.since - a.since,
    );
    const present = new Set<number>();
    sorted.forEach((person, index) => {
      present.add(person.id);
      let row = this.rows.get(person.id);
      if (!row) {
        row = new Row(person, this.actions);
        this.rows.set(person.id, row);
      }
      row.update(person, now, this.connections.get(person.networkKey) ?? 1);
      // moving a row would take the focus from its buttons
      if (this.list.children[index] !== row.root) this.list.insertBefore(row.root, this.list.children[index] ?? null);
    });
    for (const [id, row] of this.rows) {
      if (present.has(id)) continue;
      row.root.remove();
      this.rows.delete(id);
    }
    setText(this.empty, text(people.length ? 'people.noneFits' : 'people.empty'));
    setVisible(this.empty, !shown.length);
  }
}
