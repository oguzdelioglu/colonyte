// Families: players who belong together for good, see shared/family.ts. A family of which somebody is here is kept in memory
// and written to the database together with the players. Everything about its name and its members is written at once.

import { cellSide } from '../../shared/comb.ts';
import { Kind } from '../../shared/constants.ts';
import {
  AWAY_NEWS_AFTER,
  type AwayNews,
  BED_RADIUS,
  bedAngle,
  CHRONICLE,
  type ChronicleKind,
  CORNERS,
  cornerCell,
  EMBLEMS,
  FAMILY_ASK_SECONDS,
  FAMILY_BOARD_SIZE,
  FAMILY_NAME_LENGTH,
  FAMILY_OFFER,
  FAMILY_SIZE,
  type FamilyBoard,
  type FamilyCandidate,
  type FamilyHere,
  type FamilyNews,
  type FamilyNow,
  type FamilyView,
  familyLevel,
  MIN_FAMILY_POINTS,
  RANKED_FAMILY_SIZE,
  type RankedFamily,
  REPORTS_TO_HIDE,
  SEAL_COLORS,
  type Seal,
} from '../../shared/family.ts';
import {
  FAMILY_GOAL_POINTS,
  FAMILY_GOAL_SIZE,
  FAMILY_GOALS,
  type FamilyGoal,
  type FamilyGoalKind,
  type GoalKind,
  SHARED_FAMILY_GOALS,
} from '../../shared/goals.ts';
import { packStyle } from '../../shared/lineage.ts';
import { clamp } from '../../shared/rng.ts';
import type { Client } from '../client.ts';
import { hasFinishedLessons } from '../duty.ts';
import type { Entity } from '../entity.ts';
import { type Family, type Member, nobody, type RankedRow } from '../families.ts';
import type { Game } from '../game.ts';
import { levelOf, lineageOf } from '../lineage.ts';
import { cleanName, nameKey } from '../names.ts';
import type { Profile } from '../persist.ts';
import { currentWeek } from '../ranking.ts';
import { hasLink } from '../words.ts';
import { isSameHome } from './beside.ts';
import { reward } from './goals.ts';
import type { ClientMessage } from './messages.ts';

/** What the others see of a member, also while it is away. */
interface Face {
  name: string;
  kin: number;
  style: number;
}

/** A family of which somebody is here. */
interface Home {
  family: Family;
  faces: Map<string, Face>;
  /** has something that is not in the database yet */
  isNew: boolean;
}

/** The member that a line of the chronicle is about. */
interface Author {
  account: string;
  name: string;
}
const authorOf = ({ name, owner }: Entity): Author => ({ name, account: owner!.id });

interface Invitation {
  /** the account that asks */
  from: string;
  until: number;
}

/** The question to two players who are together again and again: do they want to be a family? */
interface Offer {
  /** the one who would be the head of a new family, or who is in one already, comes first */
  pair: readonly [Entity, Entity];
  agreed: Set<Entity>;
  /** for a new family, as the page of the first one words it */
  name: string;
  until: number;
}

/** Seconds between two requests that change something, between two invitations, and before the same player is asked again. */
const CHANGE_INTERVAL = 2;
const INVITE_INTERVAL = 0.4;
const REPEAT_INTERVAL = 30;
const DECLINED_PAUSE = 300;
const MAX_CANDIDATES = 50;
/** Whoever has done nothing for this long is not asked, in seconds. */
const ACTIVE_SECONDS = 45;
/** A question without an answer comes once more, a refused one does not. */
const MOST_OFFERS = 2;
/** Points and days that are worth a line in the chronicle, and every how many levels of a lineage there is one. */
const NOTABLE = { points: 50, age: 10, kin: 5 } as const;
/** The board is read again after this time. Everyone who looks in between gets the same one. */
const CACHE_MS = 4000;
const DAY_S = 86400;

const nowSeconds = () => Math.round(Date.now() / 1000);
/** '' when it cannot be used. */
const cleanFamilyName = (raw: unknown) => {
  const name = cleanName(String(raw ?? ''), '', FAMILY_NAME_LENGTH);
  return hasLink(name) ? '' : name;
};
const faceOf = (profile: Profile): Face => ({
  name: profile.name,
  kin: levelOf(profile),
  style: packStyle(lineageOf(profile).look ?? {}),
});

export class Families {
  private readonly game: Game;
  private readonly homes = new Map<number, Home>();
  /** The family of everybody who is here, and of their relatives. null: has none. */
  private readonly homeOf = new Map<string, Home | null>();
  /** Open questions by the account that is asked. */
  private readonly invitations = new Map<string, Invitation>();
  private offers: Offer[] = [];
  /** Until when a player must not ask: by the account of the player, or by those of both. */
  private readonly pauses = new Map<string, number>();
  private readonly changedAt = new WeakMap<Client, number>();
  /** Points of the visit that is going on, by account. */
  private readonly visits = new Map<string, number>();
  /** The own family, and those of the others, as each page knows them. */
  private readonly told = new WeakMap<Client, string>();
  private readonly toldOthers = new WeakMap<Client, string>();
  private board: { rows: RankedRow[]; families: number; readAt: number } | null = null;

  constructor(game: Game) {
    this.game = game;
  }

  // ---- questions of the rest of the game ----

  /** The accounts of everyone in the family of a player, with the player; empty without a family. */
  accountsWith(account: string): string[] {
    return this.find(account)?.family.members.map((member) => member.account) ?? [];
  }

  areRelatives(one: Entity, other: Entity): boolean {
    const home = one !== other && one.owner && this.find(one.owner.id);
    return !!home && !!other.owner && this.find(other.owner.id) === home;
  }

  /** The cell where a bee of a family wakes up when it was away, and where it looks; null for everybody else. */
  bedOf(account: string): { cell: number; up: number; ahead: number } | null {
    const home = this.find(account);
    const member = home && memberOf(home, account);
    if (!member) return null;
    const { world } = this.game;
    const middle = cornerCell(home.family.corner);
    const [, y, z, outward] = world.cell(middle) as [number, number, number, number];
    const [up, ahead] = [Math.cos(bedAngle(member.n)), Math.sin(bedAngle(member.n))];
    const comb = cellSide(middle) >> 1;
    const cell = world.nearestCell(comb, outward, y + up * BED_RADIUS, z + ahead * BED_RADIUS);
    return cell < 0 ? null : { cell, up, ahead };
  }

  /** What the start page shows about the family of somebody who has not joined yet. */
  summaryFor(account: string) {
    const home = this.find(account);
    if (!home) return undefined;
    const { name, emblem, color } = home.family;
    const here = this.hereOf(home).filter(({ owner }) => owner!.id !== account);
    return {
      name,
      emblem,
      color,
      level: familyLevel(home.family.points),
      here: here.map((entity) => entity.name),
      goal: this.current(home).goal!,
    };
  }

  // ---- families in memory ----

  private find(account: string): Home | null {
    const known = this.homeOf.get(account);
    if (known !== undefined) return known;
    const id = this.game.store.families.idOf(account);
    const family = id ? this.game.store.families.get(id) : null;
    if (!family) {
      this.homeOf.set(account, null);
      return null;
    }
    return this.keep(family);
  }

  private keep(family: Family): Home {
    const home: Home = { family, faces: new Map(), isNew: false };
    this.homes.set(family.id, home);
    for (const { account } of family.members) {
      this.homeOf.set(account, home);
      const profile = this.game.profileOf(account);
      if (profile) home.faces.set(account, faceOf(profile));
    }
    return home;
  }

  /** Writes what has changed, and forgets the families of which nobody is here any more. */
  save(isRestarting = false) {
    const { store, owned } = this.game;
    if (isRestarting) for (const entity of owned.values()) if (entity.client) this.farewell(entity);
    for (const [id, home] of this.homes) {
      if (home.isNew) store.families.put(home.family);
      home.isNew = false;
      if (home.family.members.some(({ account }) => owned.has(account))) continue;
      this.homes.delete(id);
      for (const { account } of home.family.members) this.homeOf.delete(account);
    }
    for (const [account, home] of this.homeOf) if (!home && !owned.has(account)) this.homeOf.delete(account);
  }

  /** The family in this week: a new one begins without points, and with another goal. */
  private current(home: Home): Family {
    const { family } = home;
    const week = currentWeek();
    if (family.week !== week || !family.goal) {
      if (family.week !== week) {
        Object.assign(family, { week, weekPoints: 0 });
        for (const member of family.members) Object.assign(member, { weekPoints: 0, share: 0 });
      }
      family.goal = this.chooseGoal(family);
      home.isNew = true;
    }
    return family;
  }

  /** From week to week something else, in a size that fits to those who were there lately. */
  private chooseGoal({ id, week, members }: Family): FamilyGoal {
    const since = nowSeconds() - FAMILY_GOAL_SIZE.days * DAY_S;
    const active = members.filter(({ seen }) => seen >= since);
    const kinds = active.some(({ kind }) => kind === Kind.hornet)
      ? SHARED_FAMILY_GOALS
      : (Object.keys(FAMILY_GOALS) as FamilyGoalKind[]);
    const k = kinds[(id + week) % kinds.length]!;
    const size = clamp(active.length, FAMILY_GOAL_SIZE.least, FAMILY_GOAL_SIZE.most);
    return { k, n: FAMILY_GOALS[k] * size, c: 0 };
  }

  private hereOf({ family }: Home): Entity[] {
    return family.members.flatMap(({ account }) => {
      const entity = this.game.owned.get(account);
      return entity?.client ? [entity] : [];
    });
  }

  // ---- what members do ----

  /** Points for the league that a member has earned. */
  earn(entity: Entity, points: number) {
    const account = entity.owner!.id;
    const home = this.find(account);
    if (!home) return;
    this.current(home).weekPoints += points;
    const member = memberOf(home, account)!;
    member.points += points;
    member.weekPoints += points;
    this.visits.set(account, (this.visits.get(account) ?? 0) + points);
    this.grow(home, points);
  }

  private grow(home: Home, points: number) {
    const { family } = home;
    const before = familyLevel(family.points);
    family.points += points;
    home.isNew = true;
    const level = familyLevel(family.points);
    if (level <= before) return;
    this.write(home, 'level', null, level, String(before));
    for (const { client } of this.hereOf(home)) client!.event({ t: 'familylevel', lv: level, from: before });
  }

  /** Somebody has done what the goal of the week could be about. */
  onDeed(entity: Entity, deed: GoalKind, amount: number) {
    const account = entity.owner!.id;
    const home = this.find(account);
    if (!home) return;
    const goal = this.current(home).goal!;
    if (goal.k !== deed || goal.c >= goal.n) return;
    goal.c = Math.min(goal.n, goal.c + amount);
    memberOf(home, account)!.share += amount;
    home.isNew = true;
    if (goal.c >= goal.n) this.complete(home, goal);
  }

  /** The goal is reached: everybody who has helped gets points for the own lineage, also those who are away. */
  private complete(home: Home, { k, n }: FamilyGoal) {
    const { store, owned } = this.game;
    this.write(home, 'goal', null, n, k);
    for (const { account, share } of home.family.members) {
      const entity = owned.get(account);
      const points = share > 0 ? FAMILY_GOAL_POINTS.lineage : 0;
      if (points && entity) reward(entity.owner!.profile, points);
      else if (points) store.accounts.change(account, (profile) => reward(profile, points));
      entity?.client?.event({ t: 'goal', k, n, pts: points, left: 0, family: home.family.name });
    }
    this.grow(home, FAMILY_GOAL_POINTS.family);
  }

  /** A life has ended, at this age in days. */
  noteLife(entity: Entity) {
    const home = entity.owner && this.find(entity.owner.id);
    if (home && entity.age >= NOTABLE.age) this.write(home, 'life', authorOf(entity), entity.age);
  }

  /** The lineage of a member has grown. */
  noteLineage(entity: Entity, before: number, level: number) {
    const home = entity.owner && this.find(entity.owner.id);
    const reached = Math.floor(level / NOTABLE.kin) * NOTABLE.kin;
    if (home && reached > before) this.write(home, 'kin', authorOf(entity), reached);
  }

  /** `who`: the member that the line is about; null: all of them. */
  private write({ family }: Home, k: ChronicleKind, who: Author | null, n = 0, what = '') {
    const line = { at: nowSeconds(), k, by: who?.name ?? '', n: Math.round(n), what };
    this.game.store.families.tell(family.id, who?.account ?? '', line);
  }

  // ---- requests of a player ----

  request(client: Client, message: ClientMessage) {
    const { entity } = client;
    if (message.do === 'report') {
      const account = entity?.owner?.id ?? this.game.store.keys.accountOf(String(message.token ?? ''));
      if (account) this.report(client, account, Number(message.id));
      return;
    }
    if (!entity?.owner) return;
    const home = this.find(entity.owner.id);
    switch (message.do) {
      case 'open':
        this.show(client, entity, home);
        break;
      case 'found':
        if (!home && this.mayChange(client)) this.foundByHand(client, entity, message);
        break;
      case 'change':
        if (home && isHead(home, entity) && this.mayChange(client)) this.change(client, entity, home, message);
        break;
      case 'people':
        if (home) client.raw({ t: 'familypeople', l: this.candidatesFor(entity) });
        break;
      case 'invite':
        if (home) this.invite(client, entity, home, Number(message.id));
        break;
      case 'accept':
        this.accept(client, entity, message);
        break;
      case 'decline':
        this.decline(entity);
        break;
      case 'leave':
        // somebody older has to take a child out
        if (home && !entity.isChild) this.leave(client, entity, home);
        break;
      case 'remove':
        if (home && isHead(home, entity)) this.removeOther(client, entity, home, Number(message.n));
        break;
    }
  }

  private mayChange(client: Client): boolean {
    const { time } = this.game;
    if (time - (this.changedAt.get(client) ?? -CHANGE_INTERVAL) < CHANGE_INTERVAL) return false;
    this.changedAt.set(client, time);
    return true;
  }

  // ---- founding and changing ----

  private foundByHand(client: Client, entity: Entity, message: ClientMessage) {
    if (entity.isChild || client.isGuest) return;
    const name = cleanFamilyName(message.name);
    if (!name) {
      this.tell(client, 'badName');
      return;
    }
    this.found(entity, name, sealFrom(message, { emblem: 0, color: 0 }));
    this.tell(client, 'founded', name);
    this.show(client, entity, this.find(entity.owner!.id));
  }

  private found(head: Entity, name: string, seal: Seal): Home {
    const { families } = this.game.store;
    const family = families.found({
      name,
      ...seal,
      corner: this.freeCorner(),
      founded: nowSeconds(),
      points: 0,
      week: currentWeek(),
      weekPoints: 0,
      goal: null,
      reporters: [],
      taken: [],
    });
    const home = this.keep(family);
    this.add(home, head);
    this.write(home, 'founded', authorOf(head));
    this.game.journal.add('familyFounded', head.client, name);
    return home;
  }

  /** The corner that the fewest families have, the best one of them. */
  private freeCorner(): number {
    const used = this.game.store.families.corners();
    let best = 0;
    for (let corner = 1; corner < CORNERS; corner++) {
      if ((used.get(corner) ?? 0) < (used.get(best) ?? 0)) best = corner;
    }
    return best;
  }

  private add(home: Home, entity: Entity) {
    const { id: account, profile } = entity.owner!;
    const { family } = home;
    let n = 1;
    while (family.members.some((member) => member.n === n)) n++;
    const now = nowSeconds();
    family.members.push({
      account,
      n,
      kind: entity.kind,
      joined: now,
      seen: now,
      points: 0,
      weekPoints: 0,
      share: 0,
    });
    // the goal grows with the family, as long as nobody has begun with it
    if (!family.goal?.c) family.goal = this.chooseGoal(family);
    home.faces.set(account, faceOf(profile));
    this.homeOf.set(account, home);
    this.invitations.delete(account);
    this.visits.delete(account);
    this.game.store.families.put(family);
  }

  private change(client: Client, entity: Entity, home: Home, message: ClientMessage) {
    const { family } = home;
    const name = message.name === undefined ? family.name : cleanFamilyName(message.name);
    if (!name || family.taken.includes(nameKey(name))) {
      this.tell(client, 'badName');
      return;
    }
    if (name !== family.name) {
      // whoever has reported the old name has to look at the new one
      Object.assign(family, { name, reporters: [] });
      this.write(home, 'renamed', authorOf(entity), 0, name);
    }
    Object.assign(family, sealFrom(message, family));
    this.game.store.families.put(family);
    this.tell(client, 'changed', name);
    this.show(client, entity, home);
  }

  // ---- new members ----

  /** Whom a member could ask, those who are closest to it first. */
  private candidatesFor(entity: Entity): FamilyCandidate[] {
    const { game } = this;
    const ranks = ['party', 'friend', 'home', 'near'] as const;
    const mates = new Set(game.parties.matesHere(entity));
    const found: (FamilyCandidate & { far: number })[] = [];
    for (const { entity: other } of game.clients) {
      if (!other?.owner || other === entity || this.areRelatives(entity, other)) continue;
      let how: FamilyCandidate['how'] | null = null;
      if (mates.has(other)) how = 'party';
      else if (game.friends.isFriend(entity, other)) how = 'friend';
      else if (isSameHome(entity.client!, other.client!)) how = 'home';
      else if (other.kind === entity.kind) how = 'near';
      if (!how || !this.mayAsk(entity, other)) continue;
      const isBusy = !!this.find(other.owner.id);
      const far = other.distanceSquaredTo(entity.body);
      found.push({ id: other.id, name: other.name, kind: other.kind, how, far, ...(isBusy ? { busy: 1 } : {}) });
    }
    found.sort((a, b) => ranks.indexOf(a.how) - ranks.indexOf(b.how) || a.far - b.far);
    return found.slice(0, MAX_CANDIDATES).map(({ far, ...candidate }) => candidate);
  }

  /** A child is only asked by somebody from the same home. The others can choose who may ask them. */
  private mayAsk(host: Entity, guest: Entity): boolean {
    if (host.isChild || guest.client?.isGuest) return false;
    if (guest.isChild) return isSameHome(host.client!, guest.client!);
    return this.game.friends.mayInvite(host, guest);
  }

  private invite(client: Client, entity: Entity, home: Home, id: number) {
    const { time, byId } = this.game;
    const guest = byId.get(id);
    if (!guest?.owner || !guest.client || guest === entity) {
      this.tell(client, 'gone');
      return;
    }
    const account = entity.owner!.id;
    const invited = guest.owner.id;
    const pair = `${account}>${invited}`;
    if (home.family.members.length >= FAMILY_SIZE) this.tell(client, 'full', home.family.name);
    else if (!this.mayAsk(entity, guest)) this.tell(client, 'closed', guest.name);
    else if (this.find(invited) || this.isAsked(guest)) this.tell(client, 'busy', guest.name);
    else if (this.isPaused(account) || this.isPaused(pair)) this.tell(client, 'wait', guest.name);
    else {
      this.pauses.set(account, time + INVITE_INTERVAL);
      this.pauses.set(pair, time + REPEAT_INTERVAL);
      this.invitations.set(invited, { from: account, until: time + FAMILY_ASK_SECONDS });
      const { name, emblem, color } = home.family;
      guest.client.raw({ t: 'familyask', by: entity.name, name, emblem, color, s: FAMILY_ASK_SECONDS });
      this.tell(client, 'asked', guest.name);
    }
  }

  private accept(client: Client, entity: Entity, message: ClientMessage) {
    const offer = this.offerTo(entity);
    if (offer) {
      this.agree(offer, entity, cleanFamilyName(message.name));
      return;
    }
    const account = entity.owner!.id;
    const invitation = this.openInvitation(account);
    this.invitations.delete(account);
    const host = invitation && this.game.owned.get(invitation.from);
    const home = host && this.find(invitation.from);
    if (!home || !host.client || this.find(account)) this.tell(client, 'gone');
    else if (home.family.members.length >= FAMILY_SIZE) this.tell(client, 'full', home.family.name);
    else this.welcomeMember(home, entity);
  }

  private welcomeMember(home: Home, entity: Entity) {
    this.add(home, entity);
    this.write(home, 'joined', authorOf(entity));
    for (const member of this.hereOf(home)) {
      if (member === entity) this.tell(entity.client!, 'youJoined', home.family.name);
      else this.tell(member.client!, 'joined', entity.name);
    }
  }

  private decline(entity: Entity) {
    const offer = this.offerTo(entity);
    if (offer) {
      this.game.bonds.noteFamilyAsked(...offer.pair, MOST_OFFERS);
      this.end(offer);
      const mate = offer.pair[0] === entity ? offer.pair[1] : offer.pair[0];
      if (mate.client) this.tell(mate.client, 'declined', entity.name);
      return;
    }
    const account = entity.owner!.id;
    const invitation = this.openInvitation(account);
    if (!invitation) return;
    this.invitations.delete(account);
    this.pauses.set(`${invitation.from}>${account}`, this.game.time + DECLINED_PAUSE);
    const host = this.game.owned.get(invitation.from);
    if (host?.client) this.tell(host.client, 'declined', entity.name);
  }

  // ---- leaving ----

  private leave(client: Client, entity: Entity, home: Home) {
    this.farewell(entity);
    this.drop(home, entity.owner!.id);
    this.tell(client, 'youLeft', home.family.name);
    if (!home.family.members.length) return;
    this.write(home, 'left', authorOf(entity));
    for (const member of this.hereOf(home)) this.tell(member.client!, 'left', entity.name);
  }

  private removeOther(client: Client, entity: Entity, home: Home, n: number) {
    const member = home.family.members.find((one) => one.n === n);
    if (!member || member.account === entity.owner!.id) return;
    const name = home.faces.get(member.account)?.name ?? '';
    const gone = this.game.owned.get(member.account)?.client;
    this.drop(home, member.account);
    this.write(home, 'removed', { name, account: member.account });
    if (gone) this.tell(gone, 'youRemoved', home.family.name);
    for (const other of this.hereOf(home)) this.tell(other.client!, 'removed', name);
    this.show(client, entity, home);
  }

  /** What the member has done stays with the family. The last one takes the family along. */
  private drop(home: Home, account: string) {
    const { family, faces } = home;
    const { families } = this.game.store;
    family.members = family.members.filter((member) => member.account !== account);
    faces.delete(account);
    this.homeOf.set(account, null);
    this.visits.delete(account);
    families.dropMember(account);
    if (family.members.length) return;
    this.homes.delete(family.id);
    families.delete(family.id);
    this.game.reports.settleFamilyNames(family.id, 'gone');
  }

  /** The account of a player is deleted. Those who are here hear that it has left. */
  erase(account: string) {
    const home = this.find(account);
    this.invitations.delete(account);
    for (const [asked, { from }] of this.invitations) if (from === account) this.invitations.delete(asked);
    for (const key of this.pauses.keys()) if (key.includes(account)) this.pauses.delete(key);
    for (const { family } of this.homes.values())
      family.reporters = family.reporters.map((one) => (one === account ? nobody() : one));
    if (home) {
      const name = home.faces.get(account)?.name ?? '';
      this.drop(home, account);
      for (const member of this.hereOf(home)) this.tell(member.client!, 'left', name);
    }
    this.homeOf.delete(account);
  }

  // ---- two who could be a family ----

  /** Once per second: who has been together for long enough? */
  private suggest() {
    const { game } = this;
    if (game.events.current) return;
    for (const here of game.parties.groups()) {
      for (const [index, one] of here.entries()) {
        for (const two of game.bonds.besideOf(one)) {
          if (here.indexOf(two) > index && this.isTime(one, two)) this.offer(one, two);
        }
      }
    }
  }

  private isTime(one: Entity, two: Entity): boolean {
    if (!this.canBeOffered(one) || !this.canBeOffered(two)) return false;
    const { seconds, asked } = this.game.bonds.historyOf(one, two);
    const first = isSameHome(one.client!, two.client!) ? FAMILY_OFFER.home : FAMILY_OFFER.apart;
    return asked < MOST_OFFERS && seconds >= first * (asked ? FAMILY_OFFER.again : 1);
  }

  /** Whether somebody has nothing more important to do right now. */
  private canBeOffered(entity: Entity): boolean {
    const { time, joints } = this.game;
    const { client } = entity;
    if (!client || client.isGuest || time - client.activeAt > ACTIVE_SECONDS) return false;
    if (!entity.isOnFeet || entity.isInTrouble || !hasFinishedLessons(entity)) return false;
    const hasChoice = entity.offers.length > 0 && time < entity.offerEndsAt;
    return !hasChoice && !joints.isBusy(entity) && !this.isAsked(entity);
  }

  private offer(one: Entity, two: Entity) {
    const { bonds } = this.game;
    const { asked } = bonds.historyOf(one, two);
    const [first, second] = [this.find(one.owner!.id), this.find(two.owner!.id)];
    // the member of a family asks. Without one it is somebody grown up
    const pair: Offer['pair'] = second || (!first && one.isChild) ? [two, one] : [one, two];
    const home = first ?? second;
    const isPossible = !(first && second) && !(home && home.family.members.length >= FAMILY_SIZE);
    if (!isPossible || !this.mayAsk(...pair)) {
      // the two are not to be looked at again every second
      bonds.noteFamilyAsked(one, two, MOST_OFFERS);
      return;
    }
    bonds.noteFamilyAsked(one, two, asked + 1);
    this.offers.push({ pair, agreed: new Set(), name: '', until: this.game.time + FAMILY_ASK_SECONDS });
    const family = home ? { name: home.family.name, emblem: home.family.emblem, color: home.family.color } : {};
    for (const [index, { client }] of pair.entries()) {
      const mate = pair[1 - index]!;
      // head: the page words the name of a new family, in which there is no name of a child
      const more = { ...(index === 0 ? { head: 1 } : {}), ...(mate.isChild ? { child: 1 } : {}), ...family };
      client!.raw({ t: 'familyask', offer: 1, by: mate.name, id: mate.id, s: FAMILY_ASK_SECONDS, ...more });
    }
  }

  private agree(offer: Offer, entity: Entity, name: string) {
    offer.agreed.add(entity);
    const [one, two] = offer.pair;
    if (entity === one) offer.name = name;
    const mate = entity === one ? two : one;
    if (!offer.agreed.has(mate)) {
      if (mate.client) this.tell(mate.client, 'agreed', entity.name);
      return;
    }
    this.end(offer);
    if (!one.client || !two.client || this.find(two.owner!.id)) return;
    const { rng } = this.game;
    const known = this.find(one.owner!.id);
    const seal = { emblem: rng.int(EMBLEMS.length), color: rng.int(SEAL_COLORS) };
    const home = known ?? this.found(one, offer.name || cleanFamilyName(one.name) || '?', seal);
    if (!known) this.tell(one.client, 'founded', home.family.name);
    if (home.family.members.length < FAMILY_SIZE) this.welcomeMember(home, two);
  }

  private end(offer: Offer) {
    this.offers = this.offers.filter((other) => other !== offer);
  }

  private offerTo = (entity: Entity) => this.offers.find(({ pair }) => pair.includes(entity));
  private isAsked = (entity: Entity) => !!this.openInvitation(entity.owner!.id) || !!this.offerTo(entity);

  private openInvitation(account: string): Invitation | undefined {
    const invitation = this.invitations.get(account);
    return invitation && invitation.until > this.game.time ? invitation : undefined;
  }

  private isPaused(key: string): boolean {
    return (this.pauses.get(key) ?? 0) > this.game.time;
  }

  // ---- arrival and departure ----

  /** The pages of players who arrive have to hear of their family and of the others again. */
  forget(client: Client) {
    this.told.delete(client);
    this.toldOthers.delete(client);
  }

  /** A member has arrived: it hears what has happened meanwhile, and the others that it is here. */
  welcome(entity: Entity) {
    const { client, owner } = entity;
    const home = owner && this.find(owner.id);
    if (!client || !home) return;
    const member = memberOf(home, owner.id)!;
    const away = nowSeconds() - member.seen;
    if (away < AWAY_NEWS_AFTER) return;
    const news = this.newsFor(home, member, entity.name);
    if (news) client.raw({ t: 'familyaway', away, ...news });
    for (const other of this.hereOf(home)) {
      // friends hear of it anyway
      if (other !== entity && !this.game.friends.isFriend(other, entity)) this.tell(other.client!, 'here', entity.name);
    }
  }

  private newsFor(home: Home, { seen }: Member, name: string): Omit<AwayNews, 'away'> | null {
    const { family, faces } = home;
    const points = new Map<string, number>();
    const add = (by: string, n: number) => points.set(by, (points.get(by) ?? 0) + n);
    const level = familyLevel(family.points);
    let before = level;
    let goal: FamilyGoalKind | null = null;
    const joined: string[] = [];
    for (const { k, by, n, what } of this.game.store.families.chronicle(family.id, seen + 1)) {
      if (k === 'level') before = Math.min(before, Number(what));
      else if (k === 'goal') goal = what as FamilyGoalKind;
      else if (k === 'played' && by !== name) add(by, n);
      else if (k === 'joined' && by !== name) joined.push(by);
    }
    // visits that are still going on
    for (const { owner } of this.hereOf(home)) {
      const face = faces.get(owner!.id);
      const earned = Math.round(this.visits.get(owner!.id) ?? 0);
      if (face && face.name !== name && earned >= NOTABLE.points) add(face.name, earned);
    }
    if (!points.size && level === before && !goal && !joined.length) return null;
    const played = [...points].map(([by, n]) => ({ by, n })).sort((a, b) => b.n - a.n);
    return { played, level, up: level - before, goal, joined };
  }

  /** The visit of a member is over: the chronicle tells what it has brought. */
  farewell(entity: Entity) {
    const account = entity.owner?.id ?? '';
    const points = this.visits.get(account) ?? 0;
    this.visits.delete(account);
    const home = points >= NOTABLE.points ? this.find(account) : null;
    if (home) this.write(home, 'played', authorOf(entity), points);
  }

  // ---- once per second ----

  step() {
    const { time } = this.game;
    this.reviewQuestions();
    this.suggest();
    for (const home of this.homes.values()) this.review(home);
    const l = this.describeHere();
    const others = JSON.stringify(l);
    for (const client of this.game.clients) {
      if (!client.entity?.owner) continue;
      this.tellFamily(client, client.entity.owner.id);
      if (this.toldOthers.get(client) === others) continue;
      this.toldOthers.set(client, others);
      client.raw({ t: 'families', l });
    }
    for (const [key, until] of this.pauses) if (time > until) this.pauses.delete(key);
  }

  private reviewQuestions() {
    const { time } = this.game;
    for (const [account, { until }] of this.invitations) if (time > until) this.invitations.delete(account);
    for (const offer of [...this.offers]) {
      const isLost = offer.pair.some((entity) => entity.gone || !entity.client || !entity.alive);
      if (time < offer.until && !isLost) continue;
      this.end(offer);
      // the page closes the question by itself
      for (const { client } of offer.pair) if (isLost && client) this.tell(client, 'gone');
    }
  }

  /** Keeps what the others see of those who are here up to date. */
  private review(home: Home) {
    const now = nowSeconds();
    this.current(home);
    for (const entity of this.hereOf(home)) {
      const { id, profile } = entity.owner!;
      const member = memberOf(home, id)!;
      if (now - member.seen >= 60) home.isNew = true;
      Object.assign(member, { seen: now, kind: entity.kind });
      home.faces.set(id, faceOf(profile));
    }
  }

  /** Tells a player about the own family when something has changed. */
  private tellFamily(client: Client, account: string) {
    const home = this.find(account);
    const now = home && this.describeNow(home, account);
    const text = now ? JSON.stringify(now) : '';
    if (text === (this.told.get(client) ?? '')) return;
    this.told.set(client, text);
    client.raw({ t: 'family', now });
  }

  /** The families of everybody who is here, for the seals on the comb and beside the names. */
  private describeHere(): FamilyHere[] {
    const found: FamilyHere[] = [];
    for (const home of this.homes.values()) {
      const beings = this.hereOf(home).map(({ id }) => id);
      const { corner, emblem, color, points } = home.family;
      if (beings.length) found.push([corner, emblem, color, familyLevel(points), beings]);
    }
    return found;
  }

  // ---- what the pages are told ----

  private describeNow(home: Home, account: string): FamilyNow {
    const family = this.current(home);
    const { name, emblem, color, corner, members } = family;
    return {
      name,
      emblem,
      color,
      corner,
      level: familyLevel(family.points),
      n: memberOf(home, account)!.n,
      ...(members[0]!.account === account ? { head: 1 as const } : {}),
      goal: family.goal!,
      members: members.map((member) => {
        const face = home.faces.get(member.account);
        return [member.n, face?.name ?? '', this.beingOf(member), member.kind, face?.style ?? 0] as const;
      }),
    };
  }

  private beingOf({ account }: Member): number {
    const entity = this.game.owned.get(account);
    return entity?.client ? entity.id : 0;
  }

  /** Everything for the window of the family. */
  private show(client: Client, { owner }: Entity, home: Home | null) {
    if (!home) {
      client.raw({ t: 'family', now: null, view: null });
      return;
    }
    const now = this.describeNow(home, owner!.id);
    const { id, founded, points, weekPoints, members } = home.family;
    const view: FamilyView = {
      ...now,
      founded,
      points: Math.round(points),
      week: Math.round(weekPoints),
      place: this.placeOf(home.family),
      list: members.map((member) => ({
        n: member.n,
        name: home.faces.get(member.account)?.name ?? '',
        kind: member.kind,
        id: this.beingOf(member),
        seen: member.seen,
        kin: home.faces.get(member.account)?.kin ?? 0,
        week: Math.round(member.weekPoints),
        points: Math.round(member.points),
        share: Math.round(member.share),
      })),
      chronicle: this.game.store.families.chronicle(id, 0, CHRONICLE.shown),
    };
    this.told.set(client, JSON.stringify(now));
    client.raw({ t: 'family', now, view });
  }

  private tell(client: Client, k: FamilyNews, by = '') {
    client.raw({ t: 'familynews', k, by });
  }

  // ---- the board of the week ----

  private placeOf({ weekPoints, members }: Family): number {
    if (weekPoints < MIN_FAMILY_POINTS || members.length < RANKED_FAMILY_SIZE) return 0;
    return this.game.store.families.placeOf(weekPoints, currentWeek());
  }

  boardFor(account: string): FamilyBoard {
    const { families } = this.game.store;
    const own = account ? this.find(account) : null;
    if (!this.board || Date.now() - this.board.readAt > CACHE_MS) {
      for (const home of this.homes.values()) {
        if (home.isNew) families.put(home.family);
        home.isNew = false;
      }
      const week = currentWeek();
      this.board = {
        rows: families.best(week, FAMILY_BOARD_SIZE),
        families: families.countRanked(week),
        readAt: Date.now(),
      };
    }
    const top = this.board.rows.map((row): RankedFamily => {
      const isOwn = row.id === own?.family.id;
      const home = this.homes.get(row.id);
      return {
        id: row.id,
        name: isOwn || row.reporters.length < REPORTS_TO_HIDE ? row.name : '',
        emblem: row.emblem,
        color: row.color,
        level: familyLevel(row.points),
        members: row.size,
        points: Math.round(row.weekPoints),
        here: home ? this.hereOf(home).length : 0,
        ...(isOwn ? { me: 1 as const } : {}),
      };
    });
    if (!own) return { top, families: this.board.families, me: null };
    const index = top.findIndex(({ me }) => me);
    const points = Math.round(this.current(own).weekPoints);
    return {
      top,
      families: this.board.families,
      me: { place: index < 0 ? this.placeOf(own.family) : index + 1, points },
    };
  }

  /** Somebody finds the name of another family bad. On the start page the ranking shows it as well. */
  private report(client: Client, account: string, id: number) {
    const { store, reports } = this.game;
    const family = this.get(id);
    if (!family || family.members.some((member) => member.account === account)) return;
    const about = { subject: String(id), name: family.name, text: '', channel: '', said: 0 } as const;
    if (reports.add(client, account, { kind: 'family', ...about }) && !family.reporters.includes(account)) {
      family.reporters.push(account);
      store.families.put(family);
      this.board = null;
    }
    this.tell(client, 'reported');
  }

  // ---- for the admin page ----

  /** A family as it is at this moment, also when nobody of it is here. */
  get(id: number): Family | null {
    return this.homes.get(id)?.family ?? this.game.store.families.get(id);
  }

  /** Gives a family another name, and it cannot have the old one again. With the same name only the reports go. */
  rename(id: number, raw: string): boolean {
    const { store, journal, reports } = this.game;
    const name = cleanFamilyName(raw);
    const family = this.get(id);
    if (!family || !name) return false;
    const { name: before, taken } = family;
    if (name === before) this.acceptName(id, name);
    else {
      store.families.tell(id, '', { at: nowSeconds(), k: 'renamed', by: '', n: 0, what: name });
      journal.add('familyRenamed', null, name);
      Object.assign(family, { name, reporters: [], taken: [...taken, nameKey(before)] });
      this.keepName(family);
    }
    reports.settleFamilyNames(id, name === before ? 'fine' : 'renamed', before);
    return true;
  }

  /** Nothing is wrong with the name: what was reported of it does not count any more. */
  acceptName(id: number, name: string) {
    const family = this.get(id);
    if (family?.name !== name) return;
    family.reporters = [];
    this.keepName(family);
  }

  /** The family cannot have this name again. As long as it has it, it gets one with its number. */
  takeName(id: number, name: string) {
    const family = this.get(id);
    if (!family) return;
    if (family.name === name) {
      const head = this.game.store.accounts.get(family.members[0]!.account);
      this.rename(id, `${head?.lang === 'tr' ? 'Aile' : 'Family'} ${id}`);
      return;
    }
    family.taken.push(nameKey(name));
    this.keepName(family);
  }

  private keepName(family: Family) {
    this.game.store.families.put(family);
    this.board = null;
  }

  dissolve(id: number): boolean {
    const { store, journal } = this.game;
    const family = this.get(id);
    if (!family) return false;
    journal.add('familyDissolved', null, family.name);
    for (const { account } of family.members) {
      const client = this.game.owned.get(account)?.client;
      if (client) this.tell(client, 'youRemoved', family.name);
      this.homeOf.delete(account);
      this.visits.delete(account);
    }
    this.homes.delete(id);
    store.families.delete(id);
    this.board = null;
    this.game.reports.settleFamilyNames(id, 'gone');
    return true;
  }
}

const memberOf = ({ family }: Home, account: string) => family.members.find((member) => member.account === account);
const isHead = ({ family }: Home, { owner }: Entity) => family.members[0]?.account === owner!.id;

/** The seal in a request. What is missing or unknown stays as it is. */
function sealFrom({ emblem, color }: ClientMessage, before: Seal): Seal {
  const pick = (value: unknown, count: number, fallback: number) =>
    Number.isInteger(value) && (value as number) >= 0 && (value as number) < count ? (value as number) : fallback;
  return { emblem: pick(emblem, EMBLEMS.length, before.emblem), color: pick(color, SEAL_COLORS, before.color) };
}
