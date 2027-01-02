// Who plays with whom, worked out from the state of every second: the parties, and those who sit at one screen.
import type { AdminMember, AdminParty, AdminPerson, AdminState } from '../../../shared/admin.ts';

/** Players who belong together, or somebody who plays alone. */
export interface Group {
  /** The same as long as the group exists. */
  key: string;
  party: AdminParty | null;
  /** Everyone who is connected, the leader first. Those who sit at one screen stand together. */
  screens: readonly (readonly AdminPerson[])[];
  /** Members without a connection. */
  missing: readonly AdminMember[];
}

/** How somebody can play, for the filter. Two at one screen are usually in a party as well. */
export const COMPANIES = ['everyone', 'couple', 'party', 'alone'] as const;
export type CompanyName = (typeof COMPANIES)[number];

type Account = Pick<AdminPerson, 'key'>;

const isAlone = ({ party, screens }: Group) => !party && screens.length === 1 && screens[0]!.length === 1;
const isOnlyWaiting = ({ screens }: Group) => screens.flat().every(({ state }) => state === 'menu');
const newestOf = ({ screens }: Group) => Math.max(...screens.flat().map(({ since }) => since));
/** Those who play come before those who wait at the start screen, and those who do it together before the others. */
const rankOf = (group: Group) => (isOnlyWaiting(group) ? 2 : 0) + (isAlone(group) ? 1 : 0);

export class Company {
  readonly parties: readonly AdminParty[];
  /** The newest first. */
  readonly groups: readonly Group[];
  /** At how many screens there is more than one. */
  readonly couples: number;
  /** The connection of every account. */
  private readonly connections = new Map<string, AdminPerson>();
  /** Everyone at a screen with more than one, by the key of the screen. */
  private readonly screens = new Map<string, AdminPerson[]>();
  private readonly partyOfAccount = new Map<string, AdminParty>();
  /** How many connections there are from every network. */
  private readonly networks = new Map<string, number>();

  constructor({ people, parties }: Pick<AdminState, 'people' | 'parties'>) {
    this.parties = parties;
    for (const person of people) {
      const { key, state, screenKey, networkKey } = person;
      // somebody can have a second page open at the start screen
      if (key && (state !== 'menu' || !this.connections.has(key))) this.connections.set(key, person);
      if (screenKey) this.screens.set(screenKey, [...(this.screens.get(screenKey) ?? []), person]);
      this.networks.set(networkKey, (this.networks.get(networkKey) ?? 0) + 1);
    }
    for (const party of parties) for (const { key } of party.members) this.partyOfAccount.set(key, party);
    this.couples = this.screens.size;
    this.groups = this.findGroups(people);
  }

  // ---- questions ----

  /** The connection of an account: the one that plays, if there is more than one. */
  connectionOf(key: string): AdminPerson | undefined {
    return this.connections.get(key);
  }
  partyOf({ key }: Account): AdminParty | undefined {
    return this.partyOfAccount.get(key);
  }
  isLeader({ key }: Account): boolean {
    return !!key && this.partyOfAccount.get(key)?.members[0]?.key === key;
  }
  /** The others at the same screen. */
  besideOf({ id, screenKey }: AdminPerson): AdminPerson[] {
    return (this.screens.get(screenKey) ?? []).filter((person) => person.id !== id);
  }
  connectionsFrom({ networkKey }: AdminPerson): number {
    return this.networks.get(networkKey) ?? 1;
  }
  nameOf(key: string): string {
    return this.connections.get(key)?.name ?? this.partyOf({ key })?.members.find((one) => one.key === key)?.name ?? '';
  }

  fits(person: AdminPerson, name: CompanyName): boolean {
    const isInCouple = this.screens.has(person.screenKey);
    const isInParty = this.isMember(person);
    if (name === 'couple') return isInCouple;
    if (name === 'party') return isInParty;
    return name === 'everyone' || !(isInCouple || isInParty);
  }

  /** The one whose task everybody here does, on their own or as company. Undefined: each of them does something else. */
  hostOf(people: readonly AdminPerson[]): AdminPerson | undefined {
    const isWith = (one: AdminPerson, other: AdminPerson) => !!one.task?.with.includes(other.key);
    return people.find(
      (person) =>
        !!person.task &&
        !person.task.their &&
        people.every((other) => other === person || isWith(other, person) || isWith(person, other)),
    );
  }

  // ---- groups ----

  /** Whether this connection is the one with which the account takes part in a party. */
  private isMember(person: AdminPerson): boolean {
    return this.partyOfAccount.has(person.key) && this.connections.get(person.key) === person;
  }

  /** Who is shown with somebody in one card. Two at one screen can be in two parties: then each of them stands in the own one. */
  private cardOf(person: AdminPerson): readonly AdminPerson[] {
    const people = this.screens.get(person.screenKey) ?? [person];
    const parties = new Set(people.filter((one) => this.isMember(one)).map((one) => this.partyOf(one)));
    return parties.size > 1 ? [person] : people;
  }

  private findGroups(people: readonly AdminPerson[]): Group[] {
    const placed = new Set<AdminPerson>();
    const place = (person: AdminPerson): readonly AdminPerson[] => {
      if (placed.has(person)) return [];
      // the one who was found first, in a party the leader, comes first
      const card = [person, ...this.cardOf(person).filter((other) => other !== person)];
      for (const one of card) placed.add(one);
      return card;
    };
    const groups = this.parties.flatMap((party): Group[] => {
      const members = party.members.map((member) => ({ member, person: this.connections.get(member.key) }));
      const screens = members.map(({ person }) => (person ? place(person) : [])).filter((card) => card.length);
      const missing = members.filter(({ person }) => !person).map(({ member }) => member);
      return screens.length ? [{ key: party.id, party, screens, missing }] : [];
    });
    for (const person of people) {
      const card = place(person);
      if (!card.length) continue;
      const key = card.length > 1 ? person.screenKey : String(person.id);
      groups.push({ key, party: null, screens: [card], missing: [] });
    }
    return groups.sort((one, other) => rankOf(one) - rankOf(other) || newestOf(other) - newestOf(one));
  }
}
