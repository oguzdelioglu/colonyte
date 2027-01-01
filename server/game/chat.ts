// The chat: messages to everyone, to the own side, to the party and to the family, and the news of the meadow. The last
// lines stay in memory for players who arrive later. Only what somebody reports is written to the database, until it is
// settled (game/reports.ts). Bots never write.
import type { AdminChatLine } from '../../shared/admin.ts';
import {
  type Channel,
  type ChatLine,
  type ChatRefusal,
  MAX_CHAT_LENGTH,
  MAX_CHAT_LINES,
  type NewsKind,
} from '../../shared/chat.ts';
import { type ChatGate, chatAge, chatGate, groupOf, isTooYoung } from '../../shared/chat-rules.ts';
import { CHAT_HOURS } from '../../shared/retention.ts';
import type { Client } from '../client.ts';
import type { Entity } from '../entity.ts';
import { nobody } from '../families.ts';
import type { Game } from '../game.ts';
import { nameKey } from '../names.ts';
import { cleanMessage, hasLink } from '../words.ts';
import { forgetAddresses } from './children.ts';
import { keyOf } from './friends.ts';
import { leaderOfWeek, rankedBeings } from './league.ts';

const MAX_NEWS_KEPT = 60;
const MAX_AGE_MS = CHAT_HOURS * 3600_000;
/** Lines that somebody who arrives is shown. */
const WELCOME_LINES = 60;

/** A player can write this many messages in a row, then one in so many seconds. */
const BURST = 4;
const SECONDS_PER_MESSAGE = 2.5;
/** The same message cannot be sent again for so long (s). */
const REPEAT_SECONDS = 30;
/** So many players have to report somebody before the server acts by itself. */
const REPORTS_FOR_SILENCE = 3;
const SILENCE_MINUTES = 10;
const MINUTE_MS = 60_000;
const HOUR_MS = 3600_000;

/** Somebody who comes back within this time (s) is no news. */
const ABSENCE_FOR_NEWS = 600;
/** Titles below this one come within the first minutes and are no news. */
const FIRST_TITLE_TOLD = 3;

interface StoredLine {
  line: ChatLine;
  /** The account that has written it; '' for news. */
  account: string;
  /** The accounts that can read it, when it is only for the party or the family; null: see `canRead`. */
  circle: ReadonlySet<string> | null;
  /** The accounts that have reported it. */
  reporters: Set<string>;
}

/** How much somebody has written lately. */
interface Pace {
  left: number;
  at: number;
  last: string;
  lastAt: number;
}

export class Chat {
  /** For the admin page: a message is new or was reported. */
  onLine: (line: AdminChatLine) => void = () => {};
  private readonly game: Game;
  private messages: StoredLine[] = [];
  private news: StoredLine[] = [];
  private count = 0;
  private lastMoment = 0;
  /** By account. */
  private readonly paces = new Map<string, Pace>();
  private readonly seenAt = new Map<string, number>();
  private season = -1;
  private leader: string | null = null;

  constructor(game: Game) {
    this.game = game;
  }

  // ---- messages ----

  say(client: Client, channel: Channel, raw: string) {
    const { entity } = client;
    if (!entity?.owner || entity.isChild) return;
    const { id, profile } = entity.owner;
    if (gateOf(entity) !== 'open') {
      this.refuse(client, 'rules');
      return;
    }
    const minutes = Math.ceil(((profile.meta.muted ?? 0) - Date.now()) / MINUTE_MS);
    if (minutes > 0) {
      this.refuse(client, 'muted', minutes);
      return;
    }
    const text = cleanMessage(raw, MAX_CHAT_LENGTH);
    if (!text) return;
    const circle = this.circleOf(id, channel);
    const refusal = this.refusalFor(id, text, channel, circle);
    if (refusal) {
      this.refuse(client, refusal);
      return;
    }
    const place = rankedBeings(this.game).find(([being]) => being === entity.id)?.[1];
    const line: ChatLine = { ...this.lineAbout(entity), ch: channel, m: text, ...(place ? { place } : {}) };
    const stored: StoredLine = { line, account: id, circle, reporters: new Set() };
    this.messages.push(stored);
    if (this.messages.length > MAX_CHAT_LINES) this.messages.shift();
    this.deliver(stored);
    this.onLine(describe(stored));
  }

  /** The accounts for which a message is meant; null for everybody. */
  private circleOf(account: string, channel: Channel): ReadonlySet<string> | null {
    if (channel === 'party') return new Set(this.game.parties.accountsWith(account));
    return channel === 'family' ? new Set(this.game.families.accountsWith(account)) : null;
  }

  private refusalFor(
    account: string,
    text: string,
    channel: Channel,
    circle: ReadonlySet<string> | null,
  ): ChatRefusal | null {
    if (circle && circle.size < 2) return channel === 'family' ? 'single' : 'alone';
    if (hasLink(text)) return 'link';
    const { time } = this.game;
    const pace = this.paces.get(account) ?? { left: BURST, at: time, last: '', lastAt: 0 };
    this.paces.set(account, pace);
    pace.left = Math.min(BURST, pace.left + (time - pace.at) / SECONDS_PER_MESSAGE);
    pace.at = time;
    if (pace.left < 1) return 'slow';
    const same = text.toLocaleLowerCase('tr');
    if (same === pace.last && time - pace.lastAt < REPEAT_SECONDS) return 'repeat';
    pace.left--;
    pace.last = same;
    pace.lastAt = time;
    return null;
  }

  private refuse(client: Client, why: ChatRefusal, minutes = 0) {
    client.raw({ t: 'chatno', why, n: minutes });
  }

  private lineAbout(entity: Entity | null) {
    return {
      n: ++this.count,
      at: this.moment(),
      name: entity?.name ?? '',
      kind: entity?.kind ?? -1,
      key: entity?.owner ? keyOf(entity) : '',
      id: entity?.id ?? 0,
    };
  }

  /** Now, but never the same moment twice: a report names a message by its author and by this. */
  private moment(): number {
    this.lastMoment = Math.max(Date.now(), this.lastMoment + 1);
    return this.lastMoment;
  }

  // ---- rules ----

  /** The player accepts the rules and belongs to this age group. Whoever is too young gives the same answer for a while. */
  acceptRules(client: Client, age: number) {
    const { entity } = client;
    if (!entity?.owner || entity.isChild) return;
    const { id, profile } = entity.owner;
    if (gateOf(entity) === 'ask') {
      profile.meta.chat = { age: groupOf(age), at: Date.now() };
      if (isTooYoung(profile.meta.chat, client.origin.country)) forgetAddresses(this.game, id);
      this.game.save(entity);
    }
    this.tellGate(client, entity);
  }

  private tellGate(client: Client, entity: Entity) {
    const { country } = client.origin;
    const isYoung = isTooYoung(entity.owner?.profile.meta.chat, country);
    client.raw({ t: 'chatgate', is: gateOf(entity), from: chatAge(country), ...(isYoung ? { young: 1 } : {}) });
  }

  // ---- news ----

  /** `entity`: whom the news is about. The name of a child is not spread. */
  tell(what: NewsKind, note = '', entity: Entity | null = null) {
    if (entity?.isChild) return;
    const line: ChatLine = { ...this.lineAbout(entity), ch: 'news', what, note };
    const stored: StoredLine = { line, account: '', circle: null, reporters: new Set() };
    this.news.push(stored);
    if (this.news.length > MAX_NEWS_KEPT) this.news.shift();
    this.deliver(stored);
  }

  tellTitle(entity: Entity, title: number) {
    if (title >= FIRST_TITLE_TOLD) this.tell('title', String(title), entity);
  }

  // ---- who reads what ----

  private canRead({ line, circle }: StoredLine, reader: Entity): boolean {
    if (!reader.owner || reader.isChild || gateOf(reader) === 'closed') return false;
    if (circle) return circle.has(reader.owner.id);
    if (line.ch === 'side' && line.kind !== reader.kind) return false;
    return !line.key || !this.game.friends.hasBlocked(reader, line.key);
  }

  private deliver(stored: StoredLine) {
    for (const client of this.game.clients) {
      if (client.entity && this.canRead(stored, client.entity))
        client.raw({ t: 'chat', l: [forReader(stored.line, client.entity)] });
    }
  }

  /** Somebody has joined, or has come back to the own bee. */
  welcome(client: Client, entity: Entity, isBack: boolean) {
    this.tellGate(client, entity);
    const key = keyOf(entity);
    const { time } = this.game;
    const l = [...this.news, ...this.messages]
      .filter((stored) => this.canRead(stored, entity))
      .map(({ line }) => forReader(line, entity))
      .sort((a, b) => a.n - b.n)
      .slice(-WELCOME_LINES);
    client.raw({ t: 'chat', l, old: 1 });
    const wasHere = time - (this.seenAt.get(key) ?? -ABSENCE_FOR_NEWS) < ABSENCE_FOR_NEWS;
    this.seenAt.set(key, time);
    if (!isBack && !wasHere) this.tell('join', '', entity);
  }

  /** The name under which somebody has written, also when the player has left. */
  nameOf(key: string): string | undefined {
    return this.messages.findLast(({ line }) => line.key === key)?.line.name;
  }

  // ---- order ----

  /** Takes lines back, also from the pages that show them. */
  private withdraw(isGone: (stored: StoredLine) => boolean) {
    const l = [...this.messages, ...this.news].filter(isGone).map(({ line }) => line.n);
    if (!l.length) return;
    this.messages = this.messages.filter((stored) => !isGone(stored));
    this.news = this.news.filter((stored) => !isGone(stored));
    for (const client of this.game.clients) client.raw({ t: 'chatgone', l });
  }

  /** Takes a message back that was written at this moment. */
  takeBack(account: string, at: number) {
    this.withdraw(({ line, account: author }) => author === account && line.at === at);
  }

  /** A name was taken away from a player: the lines that carry it disappear. `key`: see keyOf(). */
  withdrawName(account: string, key: string, name: string) {
    const isSame = (one: string) => nameKey(one) === nameKey(name);
    this.withdraw(({ line, account: author }) => {
      const isAbout = author === account || (!!key && line.key === key);
      return (isAbout && isSame(line.name)) || (line.what === 'champion' && isSame(line.note ?? ''));
    });
  }

  /** Somebody has looked at a message that was reported, and nothing is wrong with it. */
  clear(account: string, at: number) {
    const stored = this.messages.find(({ line, account: author }) => author === account && line.at === at);
    if (!stored) return;
    stored.reporters.clear();
    this.onLine(describe(stored));
  }

  /** The account of a player is deleted: with it goes what it has written, and the news about it. */
  erase(account: string, { name, key }: { name: string; key: string }) {
    for (const { reporters } of this.messages) if (reporters.delete(account)) reporters.add(nobody());
    this.withdraw(
      ({ line, account: author }) =>
        author === account || (!!key && line.key === key) || (line.what === 'champion' && line.note === name),
    );
    this.paces.delete(account);
    this.seenAt.delete(key);
  }

  report(client: Client, number: number) {
    const { entity } = client;
    const stored = this.messages.find(({ line }) => line.n === number);
    if (!entity?.owner || !stored || !this.canRead(stored, entity) || stored.line.key === keyOf(entity)) return;
    const { line, account } = stored;
    const about = { subject: account, name: line.name, text: line.m ?? '', channel: line.ch as Channel, said: line.at };
    if (!this.game.reports.add(client, entity.owner.id, { kind: 'message', ...about })) return;
    stored.reporters.add(entity.owner.id);
    this.onLine(describe(stored));
    const reporters = new Set(
      this.messages.filter((one) => one.account === account).flatMap((one) => [...one.reporters]),
    );
    if (reporters.size < REPORTS_FOR_SILENCE) return;
    // the same reports must not count again after the silence
    for (const one of this.messages) if (one.account === account) one.reporters.clear();
    this.silence(account, SILENCE_MINUTES / 60);
  }

  /** Keeps an account from writing for so many hours; 0 lifts it. */
  silence(account: string, hours: number): boolean {
    const until = hours ? Date.now() + hours * HOUR_MS : 0;
    const entity = this.game.owned.get(account);
    if (entity?.owner) {
      entity.owner.profile.meta.muted = until;
      this.game.save(entity);
      if (entity.client && until) this.refuse(entity.client, 'muted', Math.ceil(hours * 60));
      return true;
    }
    return this.game.store.accounts.change(account, ({ meta }) => {
      meta.muted = until;
    });
  }

  /** For the admin page, oldest first. */
  list(): AdminChatLine[] {
    return this.messages.map(describe);
  }

  // ---- regular work ----

  /** Once per second. */
  step() {
    const { time, sky, clients } = this.game;
    const season = Math.floor(sky.calendar.season);
    if (season !== this.season && this.season >= 0) this.tell('season', String(season));
    this.season = season;
    if (clients.size) this.watchLeader();
    for (const { entity } of clients) if (entity?.owner) this.seenAt.set(keyOf(entity), time);
    const isRecent = ({ line }: StoredLine) => Date.now() - line.at < MAX_AGE_MS;
    if (this.messages[0] && !isRecent(this.messages[0])) this.messages = this.messages.filter(isRecent);
    if (this.news[0] && !isRecent(this.news[0])) this.news = this.news.filter(isRecent);
    for (const [key, at] of this.seenAt) if (time - at > ABSENCE_FOR_NEWS) this.seenAt.delete(key);
    for (const [account, { at }] of this.paces) if (time - at > REPEAT_SECONDS) this.paces.delete(account);
  }

  private watchLeader() {
    const { account, being } = leaderOfWeek(this.game);
    const isNews = this.leader !== null && account !== this.leader;
    this.leader = account;
    const entity = this.game.byId.get(being);
    if (isNews && entity) this.tell('leader', '', entity);
  }
}

const gateOf = ({ owner, client }: Entity): ChatGate =>
  chatGate(owner?.profile.meta.chat, client?.origin.country ?? '', Date.now());

const forReader = (line: ChatLine, reader: Entity): ChatLine =>
  line.key && line.key === keyOf(reader) ? { ...line, me: 1 } : line;

const describe = ({ line, account, reporters }: StoredLine): AdminChatLine => ({
  n: line.n,
  at: line.at,
  channel: line.ch as Channel,
  name: line.name,
  kind: line.kind,
  key: account,
  text: line.m ?? '',
  reports: reporters.size,
});
