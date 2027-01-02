// Players who belong together in the list of those who are online. Two at one screen stand side by side in one card, like the
// two halves of their screen. A party is a frame around its members that tells who leads it, and for how long it exists.
import type { AdminMember, AdminPerson } from '../../../shared/admin.ts';
import { createElement, icon, setText, setVisible } from '../ui/dom.ts';
import type { Company, Group } from './company.ts';
import { createSign, taskOf } from './person.ts';
import { ConnectionFacts, type PeopleActions, type PersonRow, TimeFacts } from './person-row.ts';
import { arrange, Keeper } from './rows.ts';
import { duration, text } from './texts.ts';

/** What a frame needs to show its members. */
export interface GroupContext {
  company: Company;
  now: number;
  /** The line of somebody, with the values of this moment. */
  rowOf: (person: AdminPerson, card: readonly AdminPerson[]) => PersonRow;
}

class ScreenCard {
  readonly root: HTMLElement;
  private readonly caption = createElement('span', 'caption', {}, icon('halves'), text('company.screen'));
  private readonly halves = createElement('ul', 'halves');
  private readonly doing = createElement('b');
  private readonly together = createElement('span', 'together', {}, `${text('company.doing')}: `, this.doing);
  private readonly connection = new ConnectionFacts('in-common');
  private readonly time = new TimeFacts('in-common');

  constructor() {
    const mark = createElement('span', 'between', { 'aria-hidden': 'true' }, icon('halves'));
    this.root = createElement(
      'li',
      'screen',
      {},
      this.caption,
      createElement('div', 'joined', {}, this.halves, mark),
      createElement('div', 'below', {}, this.together, this.connection.root, this.time.root),
    );
  }

  /** `isAlone`: nobody else is in the frame, whose heading tells what the caption would. */
  update(people: readonly AdminPerson[], { company, now, rowOf }: GroupContext, isAlone: boolean) {
    setVisible(this.caption, !isAlone);
    arrange(
      this.halves,
      people.map((person) => rowOf(person, people).root),
    );
    const host = company.hostOf(people);
    setVisible(this.together, !!host);
    setText(this.doing, host ? taskOf(host) : '');
    const [first] = people;
    this.connection.update(first!, company.connectionsFrom(first!) - people.length);
    this.time.update(people, now);
  }
}

class MissingRow {
  readonly root: HTMLElement;
  private member: AdminMember;
  private readonly name = createElement('button', 'link', { type: 'button' });
  private readonly leads = createSign('queen', text('company.leads'));
  private readonly away = createElement('small');

  constructor(member: AdminMember, { onOpen }: PeopleActions) {
    this.member = member;
    this.name.addEventListener('click', () => onOpen({ key: this.member.key, id: -1 }));
    const name = createElement('span', 'named', {}, this.name, this.leads);
    this.root = createElement('li', 'missing', {}, icon('empty'), name, this.away);
  }

  update(member: AdminMember, company: Company) {
    this.member = member;
    setText(this.name, member.name || text('bans.nobody'));
    setVisible(this.leads, company.isLeader(member));
    setText(this.away, text('company.away', { time: duration(member.away) }));
  }
}

export class GroupFrame {
  readonly root: HTMLElement;
  private readonly actions: PeopleActions;
  private readonly symbol = createElement('span', 'who-icon');
  private readonly title = createElement('b');
  private readonly leader = createElement('button', 'link', { type: 'button' });
  private readonly lead: HTMLElement;
  private readonly facts = createElement('small');
  private readonly members = createElement('ul', 'members');
  private readonly cards = new Keeper<string, ScreenCard>();
  private readonly missing = new Keeper<string, MissingRow>();
  private leaderKey = '';
  private shownSymbol = '';

  constructor(actions: PeopleActions) {
    this.actions = actions;
    this.leader.addEventListener('click', () => actions.onOpen({ key: this.leaderKey, id: -1 }));
    const sign = createSign('queen', text('company.leads'));
    this.lead = createElement('span', 'named', {}, sign, `${text('company.leader')}:`, this.leader);
    const head = createElement('div', 'group-head', {}, this.symbol, this.title, this.lead, this.facts);
    this.root = createElement('li', 'group', {}, head, this.members);
  }

  update({ party, screens, missing }: Group, context: GroupContext) {
    const { company, now, rowOf } = context;
    const isCouple = screens.length === 1 && screens[0]!.length > 1 && !missing.length;
    const symbol = isCouple ? 'halves' : 'duo';
    if (this.shownSymbol !== symbol) {
      this.shownSymbol = symbol;
      this.symbol.replaceChildren(icon(symbol));
    }
    setText(this.title, text(isCouple ? 'company.screen' : 'company.party'));
    const [leader] = party?.members ?? [];
    this.leaderKey = leader?.key ?? '';
    setVisible(this.lead, !!leader);
    setText(this.leader, leader?.name || text('bans.nobody'));
    const facts = party
      ? [
          text('families.members', { n: party.members.length }),
          duration((now - party.since) / 1000),
          party.shares ? text('company.shares') : '',
        ]
      : [text('company.noParty')];
    setText(this.facts, facts.filter(Boolean).join(' · '));

    const parts = screens.map((people): HTMLElement => {
      const [first] = people;
      if (people.length === 1) return rowOf(first!, people).root;
      const card = this.cards.get(first!.screenKey, () => new ScreenCard());
      card.update(people, context, isCouple);
      return card.root;
    });
    for (const member of missing) {
      const row = this.missing.get(member.key, () => new MissingRow(member, this.actions));
      row.update(member, company);
      parts.push(row.root);
    }
    arrange(this.members, parts);
    this.cards.tidy();
    this.missing.tidy();
  }
}
