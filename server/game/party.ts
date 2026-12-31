// Parties: players of the same side who have agreed to play together and see each other everywhere. A party belongs to
// the keys of its members, so it outlives lost connections, new lives and, for a while, a restart of the server.
import { randomBytes } from 'node:crypto';
import { Mode } from '../../shared/actions.ts';
import {
  INVITATION_SECONDS,
  type MatePlace,
  MateState,
  PARTY_SIZE,
  type PartyCandidate,
  type PartyNews,
} from '../../shared/party.ts';
import type { Client } from '../client.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { keyOf } from './friends.ts';

interface Member {
  n: number;
  token: string;
  name: string;
  /** Game time at which the player was last connected. */
  seenAt: number;
}
interface Party {
  id: string;
  kind: number;
  /** The first one leads: only the leader can remove others. */
  members: Member[];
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
const MAX_CANDIDATES = 50;

/** After a restart the first one who returns is alone in the party for a while. */
const isShared = (party: Party | undefined): party is Party => !!party && party.members.length > 1;

export class Parties {
  private readonly game: Game;
  private readonly parties = new Map<string, Party>();
  private readonly partyOfToken = new Map<string, Party>();
  /** Open invitations by the key of the invited player. */
  private readonly invitations = new Map<string, Invitation>();
  /** Until when a player must not invite: by the key of the player, or by the keys of both. */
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
    const { token } = entity.owner;
    switch (message.do) {
      case 'list':
        this.list(client, entity);
        break;
      case 'invite':
        this.invite(client, entity, token, Number(message.id));
        break;
      case 'accept':
        this.accept(client, entity, token);
        break;
      case 'decline':
        this.decline(entity, token);
        break;
      case 'leave':
        this.leave(client, token);
        break;
      case 'remove':
        this.removeOther(token, Number(message.n));
        break;
    }
  }

  /** The players of the same side who could join, the nearest first. */
  private list(client: Client, entity: Entity) {
    const { time } = this.game;
    if (time - (this.listedAt.get(client) ?? -99) < LIST_INTERVAL) return;
    this.listedAt.set(client, time);
    const own = this.partyOfToken.get(entity.owner!.token);
    const found: PartyCandidate[] = [];
    for (const { entity: other } of this.game.clients) {
      if (!other?.owner || other === entity || other.kind !== entity.kind) continue;
      const party = this.partyOfToken.get(other.owner.token);
      if ((party && party === own) || this.game.friends.isBlocked(entity, other)) continue;
      const far = Math.round(Math.sqrt(other.distanceSquaredTo(entity.body)));
      found.push({ id: other.id, name: other.name, far, ...(isShared(party) ? { busy: 1 as const } : {}) });
    }
    found.sort((a, b) => a.far - b.far);
    found.length = Math.min(found.length, MAX_CANDIDATES);
    client.raw({ t: 'people', l: found });
  }

  private invite(client: Client, entity: Entity, token: string, id: number) {
    const { time, byId } = this.game;
    const target = byId.get(id);
    const isInvitable = target?.owner && target.client && target !== entity && target.kind === entity.kind;
    if (!isInvitable) {
      this.tell(client, 'gone');
      return;
    }
    const invited = target.owner!.token;
    const own = this.partyOfToken.get(token);
    const other = this.partyOfToken.get(invited);
    if (own && own === other) return;
    // both have asked each other
    if (this.openInvitation(token)?.from === invited) {
      this.accept(client, entity, token);
      return;
    }
    const pair = `${token}>${invited}`;
    if (own && own.members.length >= PARTY_SIZE) this.tell(client, 'full');
    else if (!this.game.friends.mayInvite(entity, target)) this.tell(client, 'closed', target.name);
    else if (isShared(other) || this.openInvitation(invited)) this.tell(client, 'busy', target.name);
    else if (this.isPaused(token) || this.isPaused(pair)) this.tell(client, 'wait', target.name);
    else {
      this.pauses.set(token, time + INVITE_INTERVAL);
      this.pauses.set(pair, time + REPEAT_INTERVAL);
      this.invitations.set(invited, { from: token, until: time + INVITATION_SECONDS });
      target.client!.raw({ t: 'invited', id: entity.id, by: entity.name, s: INVITATION_SECONDS });
      this.tell(client, 'invited', target.name);
    }
  }

  private accept(client: Client, entity: Entity, token: string) {
    const invitation = this.openInvitation(token);
    this.invitations.delete(token);
    const host = invitation && this.game.owned.get(invitation.from);
    if (!host?.client || host.kind !== entity.kind) this.tell(client, 'gone');
    else this.bringTogether(host, entity);
  }

  private decline(entity: Entity, token: string) {
    const invitation = this.openInvitation(token);
    if (!invitation) return;
    this.invitations.delete(token);
    this.pauses.set(`${invitation.from}>${token}`, this.game.time + DECLINED_PAUSE);
    const host = this.game.owned.get(invitation.from);
    if (host?.client) this.tell(host.client, 'declined', entity.name);
  }

  /** The player has blocked someone: an open invitation of that player is over. `key`: see game/friends.ts. */
  withdraw(entity: Entity, key: string) {
    const token = entity.owner!.token;
    const host = this.game.owned.get(this.openInvitation(token)?.from ?? '');
    if (host && keyOf(host) === key) this.invitations.delete(token);
  }

  private leave(client: Client, token: string) {
    const party = this.partyOfToken.get(token);
    if (!party) return;
    const name = this.drop(party, token);
    this.tell(client, 'youLeft');
    this.announce(party, 'left', name);
    this.dissolveIfAlone(party);
  }

  private removeOther(token: string, n: number) {
    const party = this.partyOfToken.get(token);
    if (party?.members[0]?.token !== token) return;
    const member = party.members.find((candidate) => candidate.n === n);
    if (!member || member.token === token) return;
    this.drop(party, member.token);
    const client = this.game.owned.get(member.token)?.client;
    if (client) this.tell(client, 'youRemoved');
    this.announce(party, 'removed', member.name);
    this.dissolveIfAlone(party);
  }

  // ---- arrival of a player ----

  /** `code`: the invitation code of the link through which the player came. Both sides have agreed with it. */
  welcome(entity: Entity, code: string) {
    const { owner } = entity;
    if (!owner) return;
    const known = this.partyOfToken.get(owner.token);
    if (known && known.kind !== entity.kind) this.quit(known, owner.token);
    else if (!known) this.restore(entity);
    if (!code || this.partyOfToken.has(owner.token)) return;
    for (const { entity: host } of this.game.clients) {
      if (host?.owner?.profile.meta.inv !== code || host === entity || host.kind !== entity.kind) continue;
      if (this.game.friends.isBlocked(host, entity)) return;
      this.bringTogether(host, entity);
      return;
    }
  }

  /** The server was restarted: the members remember their party. */
  private restore(entity: Entity) {
    const { token, profile } = entity.owner!;
    const saved = profile.meta.party;
    if (!saved) return;
    if (saved.kind !== entity.kind || Date.now() - saved.at > RESTORE_MS) {
      profile.meta.party = null;
      return;
    }
    let party = this.parties.get(saved.id);
    if (!party) {
      party = { id: saved.id, kind: entity.kind, members: [] };
      this.parties.set(party.id, party);
    }
    if (party.kind === entity.kind && party.members.length < PARTY_SIZE) this.add(party, token, entity.name);
  }

  // ---- members ----

  private bringTogether(host: Entity, guest: Entity) {
    const { token } = host.owner!;
    let party = this.partyOfToken.get(token);
    if (party && party.members.length >= PARTY_SIZE) {
      if (guest.client) this.tell(guest.client, 'full');
      return;
    }
    const before = this.partyOfToken.get(guest.owner!.token);
    if (before) {
      if (before === party) return;
      this.quit(before, guest.owner!.token);
    }
    if (!party) {
      party = { id: randomBytes(9).toString('base64url'), kind: host.kind, members: [] };
      this.parties.set(party.id, party);
      this.add(party, token, host.name);
    }
    this.add(party, guest.owner!.token, guest.name);
    this.announce(party, 'joined', guest.name, guest.owner!.token);
    if (guest.client) this.tell(guest.client, 'youJoined', host.name);
  }

  private add(party: Party, token: string, name: string) {
    // the smallest free number: every number has a colour of its own
    let n = 1;
    while (party.members.some((member) => member.n === n)) n++;
    party.members.push({ n, token, name, seenAt: this.game.time });
    this.partyOfToken.set(token, party);
  }

  private quit(party: Party, token: string) {
    this.announce(party, 'left', this.drop(party, token));
    this.dissolveIfAlone(party);
  }

  /** Returns the name of the member. */
  private drop(party: Party, token: string): string {
    const index = party.members.findIndex((member) => member.token === token);
    const [member] = party.members.splice(index, 1);
    this.partyOfToken.delete(token);
    const profile = this.game.owned.get(token)?.owner?.profile ?? this.game.store.get(token);
    if (profile?.meta.party) {
      profile.meta.party = null;
      this.game.store.put(token, profile);
    }
    return member?.name ?? '';
  }

  private dissolveIfAlone(party: Party) {
    if (party.members.length > 1) return;
    for (const { token } of [...party.members]) this.drop(party, token);
    this.parties.delete(party.id);
  }

  /** The keys of everyone in the party of a player, with the player; empty without a party. */
  tokensWith(token: string): string[] {
    return this.partyOfToken.get(token)?.members.map((member) => member.token) ?? [];
  }

  /** Names of the others in the party of a player. */
  matesOf(token: string): string[] {
    const members = this.partyOfToken.get(token)?.members ?? [];
    return members.filter((member) => member.token !== token).map(({ name }) => name);
  }

  // ---- regular work ----

  /** Some times per second: tells everyone where the others are, and who has come or gone. */
  step() {
    const { time, owned } = this.game;
    for (const party of [...this.parties.values()]) {
      for (const member of [...party.members]) {
        const entity = owned.get(member.token);
        if (entity?.client) {
          member.seenAt = time;
          member.name = entity.name;
          entity.owner!.profile.meta.party = { id: party.id, kind: party.kind, at: Date.now() };
        } else if (time - member.seenAt > KEEP_ABSENT) this.quit(party, member.token);
      }
      if (party.members.length) this.sendPlaces(party);
    }
    for (const { entity } of this.game.clients) if (entity) this.tellMembers(entity);
  }

  /** Seldom: forgets what is over. */
  tidy() {
    const { time } = this.game;
    for (const [token, { until }] of this.invitations) if (time > until) this.invitations.delete(token);
    for (const [key, until] of this.pauses) if (time > until) this.pauses.delete(key);
  }

  private sendPlaces({ members }: Party) {
    const { owned } = this.game;
    const places: MatePlace[] = [];
    for (const { n, token } of members) {
      const entity = owned.get(token);
      if (entity?.client) places.push(placeOf(n, entity));
    }
    if (places.length < 2) return;
    for (const { n, token } of members) {
      const l = places.filter(([other]) => other !== n);
      owned.get(token)?.client?.event({ t: 'mates', l });
    }
  }

  /** Sends the list of members when the page does not know it yet. */
  private tellMembers({ client, owner }: Entity) {
    if (!client || !owner) return;
    const party = this.partyOfToken.get(owner.token);
    const l = (isShared(party) ? party.members : []).map(({ n, token, name }) => {
      const entity = this.game.owned.get(token);
      return { n, id: entity?.client ? entity.id : 0, name };
    });
    const me = party?.members.find(({ token }) => token === owner.token)?.n ?? 0;
    const known = this.told.get(client) ?? '';
    const now = l.length ? JSON.stringify([me, l]) : '';
    if (known === now) return;
    this.told.set(client, now);
    client.raw({ t: 'party', me, l });
  }

  /** The pages of players who arrive or change their body have to hear of the party again. */
  forget(client: Client) {
    this.told.delete(client);
  }

  private tell(client: Client, k: PartyNews, by = '') {
    client.raw({ t: 'partynews', k, by });
  }

  private announce({ members }: Party, k: PartyNews, by: string, except = '') {
    for (const { token } of members) {
      if (token === except) continue;
      const client = this.game.owned.get(token)?.client;
      if (client) this.tell(client, k, by);
    }
  }

  private openInvitation(token: string): Invitation | undefined {
    const invitation = this.invitations.get(token);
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
  return [n, Math.round(x), Math.round(y), Math.round(z), Math.round(Math.max(0, entity.hp)), state];
}
