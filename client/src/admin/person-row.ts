// A line of the list of those who are online: who it is, where the bee is and how it is doing, and how the page is
// connected. Beside somebody at the same screen the line becomes one half of a card, see group-frame.ts.
import type { AdminPerson } from '../../../shared/admin.ts';
import { createElement, setText, setVisible } from '../ui/dom.ts';
import type { Company } from './company.ts';
import { createSign, placeOf, showArrival, showMeter, showOrigin, symbolOf, togetherText } from './person.ts';
import { duration, text } from './texts.ts';

/** From this many seconds without a sign of life on it is shown. */
const IDLE_SECONDS = 45;
const SLOW_PING_MS = 180;

export interface PeopleActions {
  onOpen: (person: Pick<AdminPerson, 'key' | 'id'>) => void;
  onKick: (person: AdminPerson) => void;
  onBan: (person: AdminPerson) => void;
}

/** What has led somebody here, country and device, and the address. Those at one screen have all of it in common. */
export class ConnectionFacts {
  readonly root: HTMLElement;
  private readonly arrival = createElement('span', 'from');
  private readonly device = createElement('span', 'from');
  private readonly network = createElement('small');

  constructor(className: string) {
    this.root = createElement('div', className, {}, this.arrival, this.device, this.network);
  }

  /** `others`: connections from the same network that do not belong to this line. */
  update(person: AdminPerson, others: number) {
    showArrival(this.arrival, person);
    showOrigin(this.device, person, text('people.unknown'));
    const facts = [person.ip, person.lang.toUpperCase(), others ? text('people.shared', { n: others }) : ''];
    setText(this.network, facts.filter(Boolean).join(' · '));
  }
}

/** How long somebody is connected, and how quickly the page answers. */
export class TimeFacts {
  readonly root: HTMLElement;
  private readonly since = createElement('span');
  private readonly ping = createElement('small');

  constructor(className: string) {
    this.root = createElement('div', className, {}, this.since, this.ping);
  }

  update(people: readonly AdminPerson[], now: number) {
    const ping = Math.max(...people.map((person) => person.ping));
    setText(this.since, duration((now - Math.min(...people.map(({ since }) => since))) / 1000));
    setText(this.ping, `${ping} ms`);
    this.ping.classList.toggle('warn', ping > SLOW_PING_MS);
  }
}

export class PersonRow {
  readonly root: HTMLElement;
  private person: AdminPerson;
  private readonly symbol = createElement('span', 'who-icon');
  private readonly name = createElement('button', 'link', { type: 'button' });
  private readonly leads = createSign('queen', text('company.leads'));
  private readonly beside = createSign('halves', '');
  private readonly about = createElement('small');
  private readonly place = createElement('span');
  private readonly together = createElement('small', 'together');
  private readonly idle = createElement('small', 'warn');
  private readonly health = createElement('i', 'meter');
  private readonly energy = createElement('i', 'meter energy');
  private readonly condition: HTMLElement;
  private readonly connection = new ConnectionFacts('c-connection');
  private readonly time = new TimeFacts('c-since');
  private readonly kick: HTMLButtonElement;
  private shownKind = -2;

  constructor(person: AdminPerson, { onOpen, onKick, onBan }: PeopleActions) {
    this.person = person;
    this.kick = createElement('button', 'small', { type: 'button', onclick: () => onKick(this.person) });
    this.kick.textContent = text('people.kick');
    const ban = createElement('button', 'small danger', { type: 'button', onclick: () => onBan(this.person) });
    ban.textContent = text('people.ban');
    this.condition = createElement('div', 'c-condition', {}, this.health, this.energy);
    const name = createElement('span', 'named', {}, this.name, this.leads, this.beside);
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
      createElement('div', 'c-who', {}, this.symbol, createElement('div', '', {}, name, this.about)),
      createElement('div', 'c-where', {}, this.place, this.together, this.idle),
      this.condition,
      this.connection.root,
      this.time.root,
      createElement('div', 'c-actions', {}, this.kick, ban),
    );
  }

  /** `card`: those who stand together with this one in a card of their own, which tells what they have in common. */
  update(person: AdminPerson, company: Company, now: number, card: readonly AdminPerson[]) {
    this.person = person;
    const isInGame = person.state !== 'menu';
    this.root.classList.toggle('waiting', !isInGame);
    if (this.shownKind !== person.kind) {
      this.shownKind = person.kind;
      this.symbol.replaceChildren(symbolOf(person.kind));
      this.root.dataset.kind = String(person.kind);
    }
    setText(this.name, person.name || text('people.menu'));
    setVisible(this.leads, company.isLeader(person));
    const elsewhere = company.besideOf(person).filter((other) => !card.includes(other));
    setVisible(this.beside, elsewhere.length > 0);
    this.beside.title = text('company.beside', { names: elsewhere.map(({ name }) => name).join(', ') });
    const facts = [
      text('people.day', { n: Math.floor(person.age) + 1 }),
      text('people.lives', { n: person.lives + 1 }),
      text('people.points', { n: person.points }),
    ];
    setText(this.about, isInGame ? facts.join(' · ') : '');
    setText(this.place, person.name ? placeOf(person) : '');
    setText(this.together, company.hostOf(card) && card.length > 1 ? '' : togetherText(person, company));
    setText(this.idle, person.idle > IDLE_SECONDS ? text('people.idle', { time: duration(person.idle) }) : '');
    setVisible(this.condition, person.state === 'playing');
    showMeter(this.health, text('people.health'), person.hp);
    showMeter(this.energy, text('people.energy'), person.energy);
    this.connection.update(person, company.connectionsFrom(person) - 1);
    this.time.update([person], now);
    setVisible(this.kick, isInGame);
  }
}
