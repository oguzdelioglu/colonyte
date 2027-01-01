// Friends: players who find each other again on another day, and players who are not to bother each other any more.
// Everyone keeps an own list. A friendship counts when it stands in both. Lists of players who are away are not touched:
// as soon as both are there, the two entries are compared, and what only one of them knows is brought up to date.
import { randomBytes } from 'node:crypto';
import {
  FRIEND_ASK_SECONDS,
  type FriendInfo,
  INVITERS,
  type Inviters,
  MAX_FRIENDS,
  type Relation,
} from '../../shared/friends.ts';
import type { PartyNews } from '../../shared/party.ts';
import { forgetPlayerIn } from '../accounts.ts';
import type { Client } from '../client.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** An entry in the list of a player. Stored in the profile: the names of the fields must not change. */
export interface StoredFriend {
  key: string;
  name: string;
  is: Relation;
}

const KEY_BYTES = 9;
const MAX_REQUESTS = 30;
const MAX_BLOCKED = 200;
/** Seconds between two requests of a player, and before the same player can be asked again. */
const ASK_INTERVAL = 0.4;
const REPEAT_INTERVAL = 60;
/** A friend who was away for less than this has not really been away (s). */
const SHORT_ABSENCE = 300;
/** After a restart of the server everyone comes back at once. That is no news (s). */
const RETURN_TIME = 120;

/** What becomes of the own entry when the other list says something else. undefined: nobody has to change anything. */
function settle(mine: Relation, theirs: Relation | undefined): Relation | null | undefined {
  if (mine === 'blocked') return undefined;
  const isAgreed = theirs === 'friend' || theirs === 'asked';
  if (mine === 'asked' && isAgreed) return 'friend';
  // a question stays open; also when the other one has blocked the player, who must not notice it
  const isOpen = mine === 'asked' && theirs !== undefined;
  return isAgreed || isOpen ? undefined : null;
}

export class Friends {
  private readonly game: Game;
  /** Everyone who is connected, by key. */
  private readonly present = new Map<string, Entity>();
  /** When a player was last here, by key. */
  private readonly seenAt = new Map<string, number>();
  /** Until when a player must not ask: by the key of the player, or by the keys of both. */
  private readonly pauses = new Map<string, number>();
  /** The list as each page knows it. */
  private readonly told = new WeakMap<Client, string>();

  constructor(game: Game) {
    this.game = game;
  }

  // ---- requests of a player ----

  request(client: Client, message: Record<string, unknown>) {
    const { entity } = client;
    if (!entity?.owner) return;
    const key = this.keyOfTarget(entity, message);
    switch (message.do) {
      case 'add':
        this.add(client, entity, key);
        break;
      case 'accept':
        this.accept(entity, key);
        break;
      case 'remove':
        this.end(entity, key, null);
        break;
      case 'block':
        this.block(client, entity, key);
        break;
      case 'unblock':
        if (this.relation(entity, key) === 'blocked') this.write(entity, key, null);
        break;
      case 'inviters':
        if ((INVITERS as readonly unknown[]).includes(message.who)) {
          entity.owner.profile.meta.inviters = message.who as Inviters;
          this.game.save(entity);
        }
        break;
    }
    this.tellList(entity);
  }

  /** A player is named by its key, or by its body in the world. */
  private keyOfTarget(entity: Entity, { key, id }: Record<string, unknown>): string {
    if (typeof key === 'string') return key;
    const target = this.game.byId.get(Number(id));
    return target?.owner && target !== entity ? keyOf(target) : '';
  }

  private add(client: Client, entity: Entity, key: string) {
    const { time } = this.game;
    const other = this.find(key);
    const mine = this.relation(entity, key);
    if (!other || other === entity) {
      this.tell(client, 'gone');
      return;
    }
    if (mine === 'friend') return;
    if (entity.isChild || other.isChild) {
      this.tell(client, 'closed', other.name);
      return;
    }
    const theirs = this.relation(other, keyOf(entity));
    if (mine === 'asks' || theirs === 'asked') {
      this.write(entity, key, 'asks', other.name);
      this.accept(entity, key);
      return;
    }
    const pair = `${keyOf(entity)}>${key}`;
    if (count(entity, 'friend') + count(entity, 'asked') >= MAX_FRIENDS) this.tell(client, 'friendsFull');
    else if (this.isPaused(keyOf(entity)) || this.isPaused(pair)) this.tell(client, 'wait', other.name);
    else {
      this.pauses.set(keyOf(entity), time + ASK_INTERVAL);
      this.pauses.set(pair, time + REPEAT_INTERVAL);
      this.write(entity, key, 'asked', other.name);
      this.tell(client, 'friendAsked', other.name);
      if (theirs === 'blocked' || count(other, 'asks') >= MAX_REQUESTS) return;
      this.write(other, keyOf(entity), 'asks', entity.name);
      other.client?.raw({ t: 'friendask', key: keyOf(entity), by: entity.name, s: FRIEND_ASK_SECONDS });
      this.tellList(other);
    }
  }

  private accept(entity: Entity, key: string) {
    const entry = this.entry(entity, key);
    if (entry?.is !== 'asks') return;
    if (count(entity, 'friend') >= MAX_FRIENDS) {
      if (entity.client) this.tell(entity.client, 'friendsFull');
      return;
    }
    this.write(entity, key, 'friend');
    if (entity.client) this.tell(entity.client, 'friends', entry.name);
    const other = this.find(key);
    if (other) this.compare(other, entity);
  }

  private block(client: Client, entity: Entity, key: string) {
    // somebody who has written and left again can be blocked as well
    const name = this.find(key)?.name ?? this.entry(entity, key)?.name ?? this.game.chat.nameOf(key);
    if (!name || key === keyOf(entity) || count(entity, 'blocked') >= MAX_BLOCKED) return;
    this.end(entity, key, 'blocked', name);
    this.game.parties.withdraw(entity, key);
    this.tell(client, 'blocked', name);
  }

  /** Takes the other one off the list, and the player off the list of the other one. */
  private end(entity: Entity, key: string, relation: Relation | null, name?: string) {
    this.write(entity, key, relation, name);
    const other = this.find(key);
    if (other && this.relation(other, keyOf(entity)) !== 'blocked') {
      this.write(other, keyOf(entity), null);
      this.tellList(other);
    }
  }

  /** The account of a player is deleted: it disappears from the lists of everyone who is in the game. */
  erase(key: string) {
    for (const entity of this.game.owned.values()) {
      if (!entity.owner || !forgetPlayerIn(entity.owner.profile, key)) continue;
      this.game.save(entity);
      this.tellList(entity);
    }
    this.present.delete(key);
    this.seenAt.delete(key);
    for (const pause of this.pauses.keys()) if (pause.includes(key)) this.pauses.delete(pause);
  }

  // ---- questions of the rest of the game ----

  isBlocked(entity: Entity, other: Entity): boolean {
    return this.hasBlocked(entity, keyOf(other));
  }
  hasBlocked(entity: Entity, key: string): boolean {
    return this.relation(entity, key) === 'blocked';
  }
  isFriend(entity: Entity, other: Entity): boolean {
    return this.relation(entity, keyOf(other)) === 'friend';
  }

  /** Whether `host` can invite `guest` to a party. */
  mayInvite(host: Entity, guest: Entity): boolean {
    if (host.isChild || guest.isChild) return false;
    if (this.isBlocked(guest, host) || this.isBlocked(host, guest)) return false;
    const who = guest.owner?.profile.meta.inviters ?? 'all';
    return who === 'all' || (who === 'friends' && this.relation(guest, keyOf(host)) === 'friend');
  }

  // ---- regular work ----

  /** A player has arrived. The friends who are here hear of it, unless it was gone only for a moment. */
  welcome(entity: Entity) {
    if (!entity.owner) return;
    const { time } = this.game;
    const key = keyOf(entity);
    const wasHere = time < RETURN_TIME || time - (this.seenAt.get(key) ?? -SHORT_ABSENCE) < SHORT_ABSENCE;
    this.present.set(key, entity);
    this.seenAt.set(key, time);
    for (const { key: friendKey } of [...listOf(entity)]) {
      const friend = this.find(friendKey);
      if (!friend) continue;
      this.compare(entity, friend);
      this.compare(friend, entity);
      if (!wasHere && this.relation(friend, key) === 'friend' && friend.client)
        this.tell(friend.client, 'friendHere', entity.name);
    }
    this.tellList(entity);
  }

  /** Once per second: who is here, and what has changed in the lists. */
  step() {
    const { time } = this.game;
    this.present.clear();
    for (const { entity } of this.game.clients) {
      if (!entity?.owner) continue;
      this.present.set(keyOf(entity), entity);
      this.seenAt.set(keyOf(entity), time);
    }
    for (const entity of this.present.values()) this.tellList(entity);
  }

  /** Seldom: forgets what is over. */
  tidy() {
    const { time } = this.game;
    for (const [key, until] of this.pauses) if (time > until) this.pauses.delete(key);
    for (const [key, seenAt] of this.seenAt) if (time - seenAt > SHORT_ABSENCE) this.seenAt.delete(key);
  }

  /** The pages of players who arrive have to hear of the list again. */
  forget(client: Client) {
    this.told.delete(client);
  }

  /** Brings the entry of `entity` about `other` up to date with the list of the other one. */
  private compare(entity: Entity, other: Entity) {
    const entry = this.entry(entity, keyOf(other));
    if (!entry) return;
    const relation = settle(entry.is, this.relation(other, keyOf(entity)));
    if (relation === undefined) {
      entry.name = other.name;
      return;
    }
    this.write(entity, entry.key, relation, other.name);
    if (relation === 'friend' && entity.client) this.tell(entity.client, 'friends', other.name);
    this.tellList(entity);
  }

  private tellList(entity: Entity) {
    const { client, owner } = entity;
    if (!client || !owner) return;
    const l: FriendInfo[] = listOf(entity).map(({ key, name, is }) => {
      const other = is === 'blocked' ? undefined : this.find(key);
      return { key, name: other?.name ?? name, is, id: other?.id ?? 0, kind: other?.kind ?? 0 };
    });
    const message = { t: 'friends', who: owner.profile.meta.inviters ?? 'all', l };
    const now = JSON.stringify(message);
    if (this.told.get(client) === now) return;
    this.told.set(client, now);
    client.raw(message);
  }

  // ---- the lists ----

  /** The body of a connected player. */
  private find(key: string): Entity | undefined {
    const entity = this.present.get(key);
    return entity?.client && !entity.gone ? entity : undefined;
  }
  /** The account behind a key, also of somebody who is away, or ''. */
  accountOf = (key: string) => this.find(key)?.owner?.id ?? this.game.store.accounts.withKey(key);

  private entry = (entity: Entity, key: string) => listOf(entity).find((entry) => entry.key === key);
  private relation = (entity: Entity, key: string) => this.entry(entity, key)?.is;

  private write(entity: Entity, key: string, relation: Relation | null, name?: string) {
    const list = listOf(entity);
    const index = list.findIndex((entry) => entry.key === key);
    if (index < 0 && (!relation || !name)) return;
    if (!relation) list.splice(index, 1);
    else if (index < 0) list.push({ key, name: name!, is: relation });
    else Object.assign(list[index]!, { is: relation }, name ? { name } : {});
    this.game.save(entity);
  }

  private tell(client: Client, k: PartyNews, by = '') {
    client.raw({ t: 'partynews', k, by });
  }

  private isPaused(key: string): boolean {
    return (this.pauses.get(key) ?? 0) > this.game.time;
  }
}

function listOf({ owner }: Entity): StoredFriend[] {
  const { meta } = owner!.profile;
  meta.friends ??= [];
  return meta.friends;
}

const count = (entity: Entity, relation: Relation) => listOf(entity).filter(({ is }) => is === relation).length;

/** The name of a player for the lists of others. It survives new lives, new names and the move to another device. */
export function keyOf({ owner }: Entity): string {
  const { meta } = owner!.profile;
  meta.key ??= randomBytes(KEY_BYTES).toString('base64url');
  return meta.key;
}
