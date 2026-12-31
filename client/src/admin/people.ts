// Everyone who is connected: players first, then those who look at the start screen. A row stays the same element as long
// as the connection lasts, so that its buttons can be used while the values change.

import { Mode } from '../../../shared/actions.ts';
import type { AdminPerson } from '../../../shared/admin.ts';
import { Kind } from '../../../shared/constants.ts';
import { zoneAt } from '../../../shared/world/zones.ts';
import { zoneName } from '../i18n/index.ts';
import { createElement, type IconName, icon, setText, setVisible } from '../ui/dom.ts';
import { createCard } from './card.ts';
import { type AdminKey, countryName, duration, text } from './texts.ts';

/** From this many seconds without a sign of life on it is shown. */
const IDLE_SECONDS = 45;
const SLOW_PING_MS = 180;
const LOW_SHARE = 30;

/** Whoever is not in the game looks at the start screen. */
const SYMBOLS: Record<number, IconName> = { [Kind.bee]: 'wing', [Kind.hornet]: 'hornet' };

const ACTIVITIES: Partial<Record<number, AdminKey>> = {
  [Mode.fly]: 'place.flying',
  [Mode.walk]: 'place.walking',
  [Mode.dance]: 'place.dancing',
  [Mode.cell]: 'place.cell',
  [Mode.cling]: 'place.fighting',
  [Mode.held]: 'place.fighting',
  [Mode.grapple]: 'place.fighting',
  [Mode.down]: 'place.wounded',
};

function placeOf({ state, kind, inside, x, z, mode }: AdminPerson): string {
  if (state !== 'playing') return text(state === 'menu' ? 'people.menu' : 'people.card');
  const activity = ACTIVITIES[mode];
  const home = kind === Kind.hornet ? 'place.nest' : 'place.hive';
  const place = inside ? text(home) : zoneName(zoneAt(x, z));
  return activity ? `${place} · ${text(activity)}` : place;
}

class Row {
  readonly root: HTMLElement;
  person: AdminPerson;
  private readonly symbol = createElement('span', 'who-icon');
  private readonly name = createElement('b');
  private readonly about = createElement('small');
  private readonly place = createElement('span');
  private readonly idle = createElement('small', 'warn');
  private readonly health = createElement('i', 'meter');
  private readonly energy = createElement('i', 'meter energy');
  private readonly condition: HTMLElement;
  private readonly device = createElement('span');
  private readonly network = createElement('small');
  private readonly ping = createElement('small');
  private readonly since = createElement('span');
  private readonly kick: HTMLButtonElement;
  private shownKind = -2;

  constructor(person: AdminPerson, onKick: (person: AdminPerson) => void, onBan: (person: AdminPerson) => void) {
    this.person = person;
    this.kick = createElement('button', 'small', { type: 'button', onclick: () => onKick(this.person) });
    this.kick.textContent = text('people.kick');
    const ban = createElement('button', 'small danger', { type: 'button', onclick: () => onBan(this.person) });
    ban.textContent = text('people.ban');
    this.condition = createElement('div', 'c-condition', {}, this.health, this.energy);
    this.root = createElement(
      'li',
      'person fresh',
      {},
      createElement('div', 'c-who', {}, this.symbol, createElement('div', '', {}, this.name, this.about)),
      createElement('div', 'c-where', {}, this.place, this.idle),
      this.condition,
      createElement('div', 'c-connection', {}, this.device, this.network),
      createElement('div', 'c-since', {}, this.since, this.ping),
      createElement('div', 'c-actions', {}, this.kick, ban),
    );
  }

  update(person: AdminPerson, now: number, connections: number) {
    this.person = person;
    const isInGame = person.state !== 'menu';
    if (this.shownKind !== person.kind) {
      this.shownKind = person.kind;
      this.symbol.replaceChildren(icon(SYMBOLS[person.kind] ?? 'eye'));
      this.root.dataset.kind = String(person.kind);
    }
    setText(this.name, person.name || text('people.menu'));
    const facts = [
      text('people.day', { n: Math.floor(person.age) + 1 }),
      text('people.lives', { n: person.lives + 1 }),
      text('people.points', { n: person.points }),
    ];
    setText(this.about, isInGame ? facts.join(' · ') : '');
    setText(this.place, isInGame ? placeOf(person) : '');
    setText(this.idle, person.idle > IDLE_SECONDS ? text('people.idle', { time: duration(person.idle) }) : '');
    setVisible(this.condition, person.state === 'playing');
    showMeter(this.health, text('people.health'), person.hp);
    showMeter(this.energy, text('people.energy'), person.energy);
    const origin = [countryName(person.country), person.device].filter(Boolean).join(' · ');
    setText(this.device, origin || text('people.unknown'));
    const others = connections > 1 ? ` · ${text('people.shared', { n: connections })}` : '';
    setText(this.network, `${person.network} · ${person.lang.toUpperCase()}${others}`);
    setText(this.since, duration((now - person.since) / 1000));
    setText(this.ping, `${person.ping} ms`);
    this.ping.classList.toggle('warn', person.ping > SLOW_PING_MS);
    setVisible(this.kick, isInGame);
  }
}

function showMeter(meter: HTMLElement, label: string, percent: number) {
  meter.style.setProperty('--v', String(Math.max(0, Math.min(100, percent)) / 100));
  meter.classList.toggle('low', percent < LOW_SHARE);
  meter.title = `${label} ${percent}%`;
}

export class People {
  readonly root: HTMLElement;
  private readonly rows = new Map<number, Row>();
  private readonly list = createElement('ul', 'people');
  private readonly empty = createElement('p', 'empty', {}, text('people.empty'));
  private readonly onKick: (person: AdminPerson) => void;
  private readonly onBan: (person: AdminPerson, others: number) => void;
  private connections = new Map<string, number>();

  constructor(onKick: (person: AdminPerson) => void, onBan: (person: AdminPerson, others: number) => void) {
    this.onKick = onKick;
    this.onBan = onBan;
    const columns = (['player', 'where', 'condition', 'connection', 'since'] as const).map((name) =>
      createElement('span', '', {}, text(`people.${name}`)),
    );
    const head = createElement('div', 'person-head', { 'aria-hidden': 'true' }, ...columns, createElement('span'));
    this.root = createCard('c-people', text('people.title'), head, this.list, this.empty);
  }

  update(people: AdminPerson[], now: number) {
    this.connections = new Map();
    for (const { networkKey } of people) this.connections.set(networkKey, (this.connections.get(networkKey) ?? 0) + 1);
    const sorted = [...people].sort(
      (a, b) => Number(a.state === 'menu') - Number(b.state === 'menu') || b.since - a.since,
    );
    const present = new Set<number>();
    sorted.forEach((person, index) => {
      present.add(person.id);
      let row = this.rows.get(person.id);
      if (!row) {
        row = new Row(person, this.onKick, (one) => this.onBan(one, (this.connections.get(one.networkKey) ?? 1) - 1));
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
    setVisible(this.empty, !people.length);
  }
}
