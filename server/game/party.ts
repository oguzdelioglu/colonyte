// Parties: players of the same side who have agreed to play together and see each other everywhere. A party belongs to
// the accounts of its members, so it outlives lost connections, new lives and, for a while, a restart of the server.
import { randomBytes } from 'node:crypto';
import { Mode } from '../../shared/actions.ts';
import { HEAT } from '../../shared/constants.ts';
import {
  INVITATION_SECONDS,
  type MatePlace,
  MateState,
  PARTY_SIZE,
  type PartyCandidate,
  type PartyMember,
  type PartyNews,
} from '../../shared/party.ts';
import type { Client } from '../client.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import type { Company } from './beside.ts';
import { keyOf } from './friends.ts';

export interface Member {
  n: number;
  account: string;
  name: string;
  /** Game time at which the player was last connected. */
  seenAt: number;
  /** The screen at which the player sits, see client/src/couch/record.ts; '': not told. */
  screen: string;
}
export interface Party {
  id: string;
  kind: number;
  /** The first one leads: only the leader can remove others. */
  members: Member[];
  /** ms since 1970 */
  since: number;
  /** Whether all of them share their work. Without a choice only those do who sit at one screen, see duty/team.ts. */
  shares: boolean | undefined;
}
interface Invitation {
  from: string;
  until: number;
}

/** A member who is not connected keeps the place for this long, in seconds. */
const KEEP_ABSENT = 300;
/** After a restart of the server the members find each other again within this time. */
const RESTORE_MS = 10 * 60_000;
/** Seconds between two invitations of a player, and before the same player can be invited again. */
const INVITE_INTERVAL = 0.4;
const REPEAT_INTERVAL = 30;
/** Whoever said no is not asked again by the same player for this long. */
const DECLINED_PAUSE = 180;
const LIST_INTERVAL = 0.8;
/** Seconds between two changes of what the party shares. */
const SHARE_INTERVAL = 1;
const MAX_CANDIDATES = 50;

/** After a restart the first one who returns is alone in the party for a while. */
const isShared = (party: Party | undefined): party is Party => !!party && party.members.length > 1;

/** Whether somebody else of the party sits at the same screen. */
function sitsWithAnother({ members }: Party, account: string): boolean {
  const screen = members.find((member) => member.account === account)?.screen;
  return !!screen && members.some((member) => member.account !== account && member.screen === screen);
}

export class Parties {
  private readonly game: Game;
  private readonly parties = new Map<string, Party>();
  private readonly partyOf = new Map<string, Party>();
  /** Open invitations by the account that is invited. */
  private readonly invitations = new Map<string, Invitation>();
  /** Until when a player must not invite: by the account of the player, or by those of both. */
  private readonly pauses = new Map<string, number>();
  private readonly listedAt = new WeakMap<Client, number>();
  /** The members as each page knows them. */
  private readonly told = new WeakMap<Client, string>();

  constructor(game: Game) {
    this.game = game;
  }

  // ---- requests of a player ----

  request(client: Client, message: Record<string, unknown>) {
    const { entity } = client;
    if (!entity?.owner) return;
    const { id: account } = entity.owner;
    switch (message.do) {
      case 'list':
        this.list(client, entity);
        break;
      case 'invite':
        this.invite(client, entity, account, Number(message.id));
        break;
      case 'accept':
        this.accept(client, entity, account);
        break;
      case 'decline':
        this.decline(entity, account);
        break;
      case 'leave':
        this.leave(client, account);
        break;
      case 'remove':
        this.removeOther(account, Number(message.n));
        break;
      case 'share':
        this.setSharing(client, account, message.on === 1);
        break;
    }
  }

  /** The players of the same side who could join, the nearest first. */
  private list(client: Client, entity: Entity) {
    const { time } = this.game;
    if (time - (this.listedAt.get(client) ?? -99) < LIST_INTERVAL) return;
    this.listedAt.set(client, time);
    const own = this.partyOf.get(entity.owner!.id);
    const found: PartyCandidate[] = [];
    for (const { entity: other } of this.game.clients) {
      if (!other?.owner || other === entity || other.kind !== entity.kind) continue;
      if (other.isChild || entity.isChild) continue;
      const party = this.partyOf.get(other.owner.id);
      if ((party && party === own) || this.game.friends.isBlocked(entity, other)) continue;
      const far = Math.round(Math.sqrt(other.distanceSquaredTo(entity.body)));
      found.push({ id: other.id, name: other.name, far, ...(isShared(party) ? { busy: 1 as const } : {}) });
    }
    found.sort((a, b) => a.far - b.far);
    found.length = Math.min(found.length, MAX_CANDIDATES);
    client.raw({ t: 'people', l: found });
  }

  private invite(client: Client, entity: Entity, account: string, id: number) {
    const { time, byId } = this.game;
    const target = byId.get(id);
    const isInvitable = target?.owner && target.client && target !== entity && target.kind === entity.kind;
    if (!isInvitable) {
      this.tell(client, 'gone');
      return;
    }
    const invited = target.owner!.id;
    const own = this.partyOf.get(account);
    const other = this.partyOf.get(invited);
    if (own && own === other) return;
    // both have asked each other
    if (this.openInvitation(account)?.from === invited) {
      this.accept(client, entity, account);
      return;
    }
    const pair = `${account}>${invited}`;
    if (own && own.members.length >= PARTY_SIZE) this.tell(client, 'full');
    else if (!this.game.friends.mayInvite(entity, target)) this.tell(client, 'closed', target.name);
    else if (isShared(other) || this.openInvitation(invited)) this.tell(client, 'busy', target.name);
    else if (this.isPaused(account) || this.isPaused(pair)) this.tell(client, 'wait', target.name);
    else {
      this.pauses.set(account, time + INVITE_INTERVAL);
      this.pauses.set(pair, time + REPEAT_INTERVAL);
      this.invitations.set(invited, { from: account, until: time + INVITATION_SECONDS });
      target.client!.raw({ t: 'invited', id: entity.id, by: entity.name, s: INVITATION_SECONDS });
      this.tell(client, 'invited', target.name);
    }
  }

  private accept(client: Client, entity: Entity, account: string) {
    const invitation = this.openInvitation(account);
    this.invitations.delete(account);
    const host = invitation && this.game.owned.get(invitation.from);
    if (!host?.client || host.kind !== entity.kind) this.tell(client, 'gone');
    else this.bringTogether(host, entity);
  }

  private decline(entity: Entity, account: string) {
    const invitation = this.openInvitation(account);
    if (!invitation) return;
    this.invitations.delete(account);
    this.pauses.set(`${invitation.from}>${account}`, this.game.time + DECLINED_PAUSE);
    const host = this.game.owned.get(invitation.from);
    if (host?.client) this.tell(host.client, 'declined', entity.name);
  }

  /** The player has blocked someone: an open invitation of that player is over. `key`: see game/friends.ts. */
  withdraw(entity: Entity, key: string) {
    const account = entity.owner!.id;
    const host = this.game.owned.get(this.openInvitation(account)?.from ?? '');
    if (host && keyOf(host) === key) this.invitations.delete(account);
  }

  private leave(client: Client, account: string) {
    const party = this.partyOf.get(account);
    if (!party) return;
    const name = this.drop(party, account);
    this.tell(client, 'youLeft');
    this.announce(party, 'left', name);
    this.dissolveIfAlone(party);
  }

  private removeOther(account: string, n: number) {
    const party = this.partyOf.get(account);
    if (party?.members[0]?.account !== account) return;
    const member = party.members.find((candidate) => candidate.n === n);
    if (!member || member.account === account) return;
    this.drop(party, member.account);
    const client = this.game.owned.get(member.account)?.client;
    if (client) this.tell(client, 'youRemoved');
    this.announce(party, 'removed', member.name);
    this.dissolveIfAlone(party);
  }

  /** Every member can change it, and the others are told who it was. */
  private setSharing(client: Client, account: string, isOn: boolean) {
    const party = this.partyOf.get(account);
    const pause = `${account} share`;
    if (!isShared(party) || this.isPaused(pause) || this.sharesWork(party, account) === isOn) return;
    this.pauses.set(pause, this.game.time + SHARE_INTERVAL);
    // switched off by somebody at another screen: two who sit at one screen go on together
    party.shares = isOn || (sitsWithAnother(party, account) ? false : undefined);
    this.announce(party, isOn ? 'shareOn' : 'shareOff', client.entity?.name ?? '');
    this.game.teams.step();
  }

  /** The account of a player is deleted. */
  erase(account: string) {
    this.invitations.delete(account);
    for (const [asked, { from }] of this.invitations) if (from === account) this.invitations.delete(asked);
    for (const key of this.pauses.keys()) if (key.includes(account)) this.pauses.delete(key);
    const party = this.partyOf.get(account);
    if (party) this.quit(party, account);
  }

  // ---- arrival of a player ----

  /** `company`: with whom the player has come to play. Both sides have agreed to it. */
  welcome(entity: Entity, company: Company | null) {
    const { owner } = entity;
    if (!owner) return;
    const known = this.partyOf.get(owner.id);
    if (known && known.kind !== entity.kind) this.quit(known, owner.id);
    else if (!known) this.restore(entity);
    if (!company || this.game.friends.isBlocked(company.host, entity)) return;
    // whoever only follows a link stays in the party from before
    if (company.isAtScreen || !this.partyOf.has(owner.id)) this.bringTogether(company.host, entity);
  }

  /** The server was restarted: the members remember their party. */
  private restore(entity: Entity) {
    const { id: account, profile } = entity.owner!;
    const saved = profile.meta.party;
    if (!saved) return;
    if (saved.kind !== entity.kind || Date.now() - saved.at > RESTORE_MS) {
      profile.meta.party = null;
      return;
    }
    let party = this.parties.get(saved.id);
    if (!party) {
      const { id, since = Date.now(), shares } = saved;
      party = { id, kind: entity.kind, members: [], since, shares };
      this.parties.set(party.id, party);
    }
    if (party.kind === entity.kind && party.members.length < PARTY_SIZE) this.add(party, account, entity.name);
  }

  // ---- members ----

  private bringTogether(host: Entity, guest: Entity) {
    const { id: account } = host.owner!;
    let party = this.partyOf.get(account);
    if (party && party.members.length >= PARTY_SIZE) {
      if (guest.client) this.tell(guest.client, 'full');
      return;
    }
    const before = this.partyOf.get(guest.owner!.id);
    if (before) {
      if (before === party) return;
      this.quit(before, guest.owner!.id);
    }
    if (!party) {
      const id = randomBytes(9).toString('base64url');
      party = { id, kind: host.kind, members: [], since: Date.now(), shares: undefined };
      this.parties.set(party.id, party);
      this.add(party, account, host.name);
    }
    this.add(party, guest.owner!.id, guest.name);
    this.announce(party, 'joined', guest.name, guest.owner!.id);
    if (guest.client) this.tell(guest.client, 'youJoined', host.name);
  }

  private add(party: Party, account: string, name: string) {
    // the smallest free number: every number has a colour of its own
    let n = 1;
    while (party.members.some((member) => member.n === n)) n++;
    const screen = this.game.owned.get(account)?.client?.origin.screen ?? '';
    party.members.push({ n, account, name, seenAt: this.game.time, screen });
    this.partyOf.set(account, party);
  }

  private quit(party: Party, account: string) {
    this.announce(party, 'left', this.drop(party, account));
    this.dissolveIfAlone(party);
  }

  /** Returns the name of the member. */
  private drop(party: Party, account: string): string {
    const index = party.members.findIndex((member) => member.account === account);
    const [member] = party.members.splice(index, 1);
    this.partyOf.delete(account);
    const profile = this.game.profileOf(account);
    if (profile?.meta.party) {
      profile.meta.party = null;
      this.game.store.put(account, profile);
    }
    return member?.name ?? '';
  }

  private dissolveIfAlone(party: Party) {
    if (party.members.length > 1) return;
    for (const { account } of [...party.members]) this.drop(party, account);
    this.parties.delete(party.id);
  }

  /** The accounts of everyone in the party of a player, with the player; empty without a party. */
  accountsWith(account: string): string[] {
    return this.partyOf.get(account)?.members.map((member) => member.account) ?? [];
  }

  /** Whether two players are in the same party. */
  areMates(one: Entity, other: Entity): boolean {
    const party = one !== other && one.owner && this.partyOf.get(one.owner.id);
    return !!party && !!other.owner && this.partyOf.get(other.owner.id) === party;
  }

  /** Whether two players of one party sit at the same screen. */
  areAtOneScreen(one: Entity, other: Entity): boolean {
    const screen = one.client?.origin.screen;
    return !!screen && other.client?.origin.screen === screen && this.areMates(one, other);
  }

  /** The others in the party of a player who are here. */
  matesHere(entity: Entity): Entity[] {
    const party = entity.owner && this.partyOf.get(entity.owner.id);
    return party ? this.presentOf(party).filter((mate) => mate !== entity) : [];
  }

  /** Every party, for the admin page. */
  all(): readonly Party[] {
    return [...this.parties.values()].filter(isShared);
  }

  /** Those who are here, for every party with more than one of them. */
  groups(): Entity[][] {
    return [...this.parties.values()].map((party) => this.presentOf(party)).filter((here) => here.length > 1);
  }

  private presentOf({ members }: Party): Entity[] {
    return members.flatMap(({ account }) => {
      const entity = this.game.owned.get(account);
      return entity?.client ? [entity] : [];
    });
  }

  /** Number of a player in the party, 0 without one. */
  numberOf(account: string): number {
    return this.partyOf.get(account)?.members.find((member) => member.account === account)?.n ?? 0;
  }

  // ---- who shares the work, see duty/team.ts ----

  /** The accounts of everyone who shares with somebody, by a name for each team. */
  sharing(): Map<string, string[]> {
    const teams = new Map<string, string[]>();
    for (const { id, members, shares } of this.parties.values()) {
      if (shares === false) continue;
      for (const { account, screen } of members) {
        const atScreen = screen && `${id} ${screen}`;
        const key = shares ? id : atScreen;
        if (key) teams.set(key, [...(teams.get(key) ?? []), account]);
      }
    }
    for (const [key, accounts] of teams) if (accounts.length < 2) teams.delete(key);
    return teams;
  }

  sharesWork(party: Party, account: string): boolean {
    return party.shares ?? sitsWithAnother(party, account);
  }

  /** The others in the party of a player. */
  matesOf(account: string): Member[] {
    const members = this.partyOf.get(account)?.members ?? [];
    return members.filter((member) => member.account !== account);
  }

  // ---- regular work ----

  /** Some times per second: tells everyone where the others are, and who has come or gone. */
  step() {
    const { time, owned } = this.game;
    for (const party of [...this.parties.values()]) {
      for (const member of [...party.members]) {
        const entity = owned.get(member.account);
        if (entity?.client) {
          const { id, kind, since, shares } = party;
          Object.assign(member, { seenAt: time, name: entity.name, screen: entity.client.origin.screen });
          const saved = { id, kind, at: Date.now(), since };
          entity.owner!.profile.meta.party = shares === undefined ? saved : { ...saved, shares };
        } else if (time - member.seenAt > KEEP_ABSENT) this.quit(party, member.account);
      }
      if (party.members.length) this.sendPlaces(party);
    }
    for (const { entity } of this.game.clients) if (entity) this.tellMembers(entity);
  }

  /** Seldom: forgets what is over. */
  tidy() {
    const { time } = this.game;
    for (const [account, { until }] of this.invitations) if (time > until) this.invitations.delete(account);
    for (const [key, until] of this.pauses) if (time > until) this.pauses.delete(key);
  }

  private sendPlaces({ members }: Party) {
    const { owned } = this.game;
    const places: MatePlace[] = [];
    for (const { n, account } of members) {
      const entity = owned.get(account);
      if (entity?.client) places.push(placeOf(n, entity));
    }
    if (places.length < 2) return;
    for (const { n, account } of members) {
      const l = places.filter(([other]) => other !== n);
      owned.get(account)?.client?.event({ t: 'mates', l });
    }
  }

  /** Sends the list of members when the page does not know it yet. */
  private tellMembers({ client, owner }: Entity) {
    if (!client || !owner) return;
    const party = this.partyOf.get(owner.id);
    const l = (isShared(party) ? party.members : []).map(({ n, account, name }): PartyMember => {
      const entity = this.game.owned.get(account);
      const member = { n, id: entity?.client ? entity.id : 0, name };
      return account === owner.id ? member : { ...member, bond: this.game.bonds.infoOf(owner.id, account) };
    });
    const me = this.numberOf(owner.id);
    const share = isShared(party) && this.sharesWork(party, owner.id) ? 1 : 0;
    const known = this.told.get(client) ?? '';
    const now = l.length ? JSON.stringify([me, l, share]) : '';
    if (known === now) return;
    this.told.set(client, now);
    client.raw({ t: 'party', me, l, share });
  }

  /** The pages of players who arrive or change their body have to hear of the party again. */
  forget(client: Client) {
    this.told.delete(client);
  }

  private tell(client: Client, k: PartyNews, by = '') {
    client.raw({ t: 'partynews', k, by });
  }

  private announce({ members }: Party, k: PartyNews, by: string, except = '') {
    for (const { account } of members) {
      if (account === except) continue;
      const client = this.game.owned.get(account)?.client;
      if (client) this.tell(client, k, by);
    }
  }

  private openInvitation(account: string): Invitation | undefined {
    const invitation = this.invitations.get(account);
    return invitation && invitation.until > this.game.time ? invitation : undefined;
  }

  private isPaused(key: string): boolean {
    return (this.pauses.get(key) ?? 0) > this.game.time;
  }
}

function placeOf(n: number, entity: Entity): MatePlace {
  const { x, y, z } = entity.body;
  let state: number = MateState.fine;
  if (!entity.alive || entity.body.mode === Mode.dead) state = MateState.dead;
  else if (entity.hp <= 0) state = MateState.down;
  else if (entity.inside > 0.5) state = MateState.inside;
  const place: MatePlace = [n, Math.round(x), Math.round(y), Math.round(z), Math.round(Math.max(0, entity.hp)), state];
  if (state !== MateState.dead && state !== MateState.down && entity.heat < HEAT.takeoff) place.push(1);
  return place;
}
