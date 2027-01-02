// Two players of a party who are beside each other: their bond grows, and what it has reached works for both. See
// shared/bond.ts.
import { Mode } from '../../shared/actions.ts';
import {
  ADVENTURE_POINTS,
  type Adventure,
  CHAPTERS,
  type SharedPage,
  type Tale,
  type Tales,
} from '../../shared/adventures.ts';
import { BOND_GIFTS, BOND_POINTS, type BondGift, type BondInfo, bondStep, TOGETHER } from '../../shared/bond.ts';
import type { Contest } from '../../shared/joint.ts';
import { WARMTH } from '../../shared/rules.ts';
import { type Bond, type Pair, pairOf } from '../bonds.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { dressOf, today } from '../lineage.ts';

/** Whoever has done nothing for this long is not playing together with anybody, in seconds. */
const ACTIVE_SECONDS = 90;
/** Somebody who is called again and again is only led to the caller after this pause, in seconds. */
const CALL_PAUSE = 30;
/** Warming each other counts once in this time, in seconds. */
const WARMING_PAUSE = 120;
/** Whoever sits beside a friend stays warm until the next look, in seconds. */
const HUDDLE_SECONDS = 1.5;
/** So many pages that players have earned together are shown in the album, the latest ones first. */
const MOST_PAGES = 30;

const NO_BOND: Bond = { points: 0, seconds: 0, tasks: 0, relay: 0, since: 0, seen: 0, asked: 0, more: {} };

const nowSeconds = () => Math.round(Date.now() / 1000);

export class Bonds {
  private readonly game: Game;
  /** The bonds of those who are here. Written to the database together with the players. */
  private readonly known = new Map<string, { pair: Pair; bond: Bond; isNew: boolean }>();
  private readonly calledAt = new Map<string, number>();
  private readonly warmedAt = new Map<string, number>();

  constructor(game: Game) {
    this.game = game;
  }

  // ---- questions of the rest of the game ----

  /** What a player is told about the bond with another one. */
  infoOf(one: string, other: string): BondInfo {
    const { pair, bond } = this.entry(one, other);
    const { points, seconds, tasks, relay, since, more } = bond;
    const wins = Object.entries(more.wins ?? {}).map(([k, [a, b]]) => [k, pair[0] === one ? [a, b] : [b, a]]);
    return {
      points: Math.floor(points),
      minutes: Math.floor(seconds / 60),
      tasks,
      relay,
      since,
      wins: wins.length ? Object.fromEntries(wins) : undefined,
      tales: more.tales,
    };
  }

  /** How far two players are in the adventures. */
  talesOf(one: Entity, other: Entity): Tales {
    return this.entry(one.owner!.id, other.owner!.id).bond.more.tales ?? {};
  }

  /** The adventures that an account has finished with others. */
  pagesOf(account: string): SharedPage[] {
    this.save();
    const { store } = this.game;
    const lookOf = (id: string) => {
      const profile = this.game.profileOf(id);
      return profile ? dressOf(profile, false) : 0;
    };
    return store.bonds
      .of(account)
      .flatMap(({ other, more }) =>
        Object.entries(more.tales ?? {}).map(([adventure, [, day]]) => ({
          adventure: adventure as Adventure,
          day,
          other,
        })),
      )
      .filter(({ day }) => day > 0)
      .sort((one, two) => two.day - one.day)
      .slice(0, MOST_PAGES)
      .map(({ adventure, day, other }) => ({
        adventure,
        day,
        by: store.accounts.nameOf(other),
        looks: [lookOf(account), lookOf(other)],
      }));
  }

  /** Whether the bond of two players is strong enough for a gift. Both have to be in the same party. */
  gives(gift: BondGift, one: Entity, other: Entity): boolean {
    if (!this.game.parties.areMates(one, other)) return false;
    return bondStep(this.entry(one.owner!.id, other.owner!.id).bond.points) >= BOND_GIFTS[gift].step;
  }

  /** The members of the party of a player who are beside it right now. */
  besideOf(entity: Entity): Entity[] {
    return this.game.parties.matesHere(entity).filter((mate) => areTogether(entity, mate));
  }

  /** How long two players have been side by side in all, in seconds, and how often they were asked to be a family. */
  historyOf(one: Entity, other: Entity): Readonly<Pick<Bond, 'seconds' | 'asked'>> {
    return this.entry(one.owner!.id, other.owner!.id).bond;
  }

  noteFamilyAsked(one: Entity, other: Entity, times: number) {
    const entry = this.entry(one.owner!.id, other.owner!.id);
    entry.bond.asked = Math.max(entry.bond.asked, times);
    entry.isNew = true;
  }

  // ---- what strengthens it ----

  /** Once per second: who is beside whom. */
  step() {
    const { owned, parties } = this.game;
    for (const entity of owned.values()) {
      entity.bondBeside = 0;
      entity.bondAnywhere = 0;
    }
    for (const mates of parties.groups()) {
      for (const [index, one] of mates.entries()) for (const other of mates.slice(index + 1)) this.review(one, other);
    }
  }

  private review(one: Entity, other: Entity) {
    const reached = bondStep(this.entry(one.owner!.id, other.owner!.id).bond.points);
    const isBeside = areTogether(one, other);
    for (const entity of [one, other]) {
      entity.bondAnywhere = Math.max(entity.bondAnywhere, reached);
      if (isBeside) entity.bondBeside = Math.max(entity.bondBeside, reached);
      if (areHuddled(one, other)) entity.cosyUntil = Math.max(entity.cosyUntil, this.game.time + HUDDLE_SECONDS);
    }
    if (isBeside && this.isActive(one) && this.isActive(other)) this.strengthen(one, other, 1 / 60, { seconds: 1 });
  }

  private isActive({ client }: Entity): boolean {
    return !!client && this.game.time - client.activeAt < ACTIVE_SECONDS;
  }

  /** The two have finished a task for two. */
  countTask(one: Entity, other: Entity) {
    this.strengthen(one, other, BOND_POINTS.task, { tasks: 1 });
  }

  /** The two have finished work that their party shares. */
  countShared(one: Entity, other: Entity) {
    this.strengthen(one, other, BOND_POINTS.shared, { tasks: 1 });
  }

  /** The time of a relay race. Returns the best one of the two before it, 0 for their first. */
  recordRelay(one: Entity, other: Entity, ms: number): number {
    const entry = this.entry(one.owner!.id, other.owner!.id);
    const before = entry.bond.relay;
    if (!before || ms < before) {
      entry.bond.relay = ms;
      entry.isNew = true;
    }
    return before;
  }

  /** A contest is over. Returns how often each of the two has won it; nobody wins a draw. */
  countContest(one: Entity, other: Entity, k: Contest, winner: Entity | null): [one: number, other: number] {
    const entry = this.entry(one.owner!.id, other.owner!.id);
    const { pair, bond } = entry;
    entry.isNew = true;
    const winsOf = (account: string) => {
      const before = bond.more.wins?.[k]?.[account === pair[0] ? 0 : 1] ?? 0;
      return before + Number(winner?.owner?.id === account);
    };
    bond.more = { ...bond.more, wins: { ...bond.more.wins, [k]: [winsOf(pair[0]), winsOf(pair[1])] } };
    const won = (entity: Entity) => bond.more.wins![k]![entity.owner!.id === pair[0] ? 0 : 1];
    return [won(one), won(other)];
  }

  /** The two have finished a chapter of an adventure. Returns whether it was the last one. */
  countChapter(one: Entity, other: Entity, [adventure, chapter]: Tale): boolean {
    const entry = this.entry(one.owner!.id, other.owner!.id);
    const { bond } = entry;
    const isEnd = chapter >= CHAPTERS - 1;
    const day = bond.more.tales?.[adventure]?.[1] ?? 0;
    const reached = isEnd ? ([0, day || today()] as const) : ([chapter + 1, day] as const);
    bond.more = { ...bond.more, tales: { ...bond.more.tales, [adventure]: reached } };
    entry.isNew = true;
    if (isEnd) this.strengthen(one, other, ADVENTURE_POINTS);
    return isEnd;
  }

  /** One has saved the other. */
  countRescue(rescuer: Entity, wounded: Entity) {
    if (this.game.parties.areMates(rescuer, wounded)) this.strengthen(rescuer, wounded, BOND_POINTS.rescue);
  }

  /** One has warmed the other. */
  countWarming(one: Entity, other: Entity) {
    const { time } = this.game;
    const key = pairOf(one.owner!.id, other.owner!.id).join(' ');
    if (time - (this.warmedAt.get(key) ?? -WARMING_PAUSE) < WARMING_PAUSE) return;
    this.warmedAt.set(key, time);
    this.strengthen(one, other, BOND_POINTS.warmth);
  }

  /** Adds points to the bond of two players. Both hear about it when that reaches the next step. */
  strengthen(one: Entity, other: Entity, points: number, { seconds = 0, tasks = 0 } = {}) {
    const entry = this.entry(one.owner!.id, other.owner!.id);
    const { bond } = entry;
    const before = bondStep(bond.points);
    bond.points += points;
    bond.seconds += seconds;
    bond.tasks += tasks;
    bond.seen = nowSeconds();
    bond.since ||= bond.seen;
    entry.isNew = true;
    const reached = bondStep(bond.points);
    if (reached === before) return;
    one.client?.event({ t: 'bond', id: other.id, by: other.name, lv: reached });
    other.client?.event({ t: 'bond', id: one.id, by: one.name, lv: reached });
  }

  // ---- what it gives ----

  /** The signal "come here": whoever has a strong bond with the caller is led to it, however far away. */
  call(caller: Entity) {
    const { time, parties } = this.game;
    for (const mate of parties.matesHere(caller)) {
      const key = `${caller.owner!.id}>${mate.owner!.id}`;
      if (!this.gives('call', caller, mate) || time - (this.calledAt.get(key) ?? -CALL_PAUSE) < CALL_PAUSE) continue;
      this.calledAt.set(key, time);
      mate.client?.event({ t: 'call', id: caller.id, by: caller.name, s: BOND_GIFTS.call.seconds });
    }
  }

  // ---- storage ----

  /** The account of a player is deleted. */
  erase(account: string) {
    for (const [key, { pair }] of this.known) if (pair.includes(account)) this.known.delete(key);
  }

  private entry(one: string, other: string) {
    const pair = pairOf(one, other);
    const key = pair.join(' ');
    let entry = this.known.get(key);
    if (!entry) {
      const bond = this.game.store.bonds.get(pair) ?? { ...NO_BOND };
      entry = { pair, bond, isNew: false };
      this.known.set(key, entry);
    }
    return entry;
  }

  /** Writes what has changed, and forgets the bonds of those who have left. */
  save() {
    const { store, owned, time } = this.game;
    for (const [key, entry] of this.known) {
      if (entry.isNew) store.bonds.put(entry.pair, entry.bond);
      entry.isNew = false;
      if (!entry.pair.some((account) => owned.has(account))) this.known.delete(key);
    }
    for (const [key, calledAt] of this.calledAt) if (time - calledAt > CALL_PAUSE) this.calledAt.delete(key);
    for (const [key, warmedAt] of this.warmedAt) if (time - warmedAt > WARMING_PAUSE) this.warmedAt.delete(key);
  }
}

const isPlaying = (entity: Entity) => !!entity.client && entity.alive;

/** Both sit, side by side. */
const areHuddled = (one: Entity, other: Entity) =>
  one.body.mode === Mode.walk &&
  other.body.mode === Mode.walk &&
  one.distanceSquaredTo(other.body) < WARMTH.huddle * WARMTH.huddle;

const areTogether = (one: Entity, other: Entity) =>
  isPlaying(one) && isPlaying(other) && one.distanceSquaredTo(other.body) < TOGETHER * TOGETHER;
