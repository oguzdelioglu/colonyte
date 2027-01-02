// Permanent storage: the players, the keys that open their accounts, and the colony in a single row. One file, through
// node:sqlite.
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AdminArrival, Ban } from '../shared/admin.ts';
import type { ChatAnswer } from '../shared/chat-rules.ts';
import { Kind } from '../shared/constants.ts';
import type { Inviters } from '../shared/friends.ts';
import type { KeyHolder } from '../shared/people.ts';
import { MIN_POINTS, type Period, type Standing } from '../shared/ranking.ts';
import type { Results } from '../shared/records.ts';
import { ACCOUNT_DAYS, BACKUP_DAYS, BACKUP_HOURS } from '../shared/retention.ts';
import { Accounts } from './accounts.ts';
import { ALBUM_SCHEMA, Album } from './album.ts';
import { BONDS_SCHEMA, BondTable } from './bonds.ts';
import type { RaceRecord } from './duty/race.ts';
import type { SavedLife } from './entity.ts';
import { ErasedAccounts } from './erased.ts';
import { FAMILIES_SCHEMA, FamilyTable } from './families.ts';
import type { StoredFriend } from './game/friends.ts';
import { HALL_SCHEMA, Hall } from './hall.ts';
import { KEYS_SCHEMA, Keys, randomCode } from './keys.ts';
import type { Legacies, SharedLegacy } from './legacy.ts';
import type { StoredLineage } from './lineage.ts';
import { LOGINS_SCHEMA, LoginTable } from './logins.ts';
import { pointsOf, storedTallies, type Tallies, talliesOf, tallyFromLives } from './ranking.ts';
import { REPORTS_SCHEMA, ReportTable } from './reports.ts';
import { VISITS_SCHEMA, Visits } from './visits.ts';

const INVITE_LENGTH = 6;
const DAY_MS = 86400000;
const KEPT_BACKUPS = (BACKUP_DAYS * 24) / BACKUP_HOURS;
const BACKUP_FILE = /^colonyte-\d{17}\.db$/;

const SCHEMA =
  // secure_delete: what is deleted does not stay behind in the free parts of the file
  'PRAGMA journal_mode=WAL;PRAGMA synchronous=NORMAL;PRAGMA secure_delete=ON;CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY,code TEXT,updated INTEGER,data TEXT);CREATE INDEX IF NOT EXISTS pcode ON players(code);CREATE TABLE IF NOT EXISTS world(k TEXT PRIMARY KEY,v TEXT);';

/**
 * Columns that came later, for the ranking and the admin page. They repeat what the profile says, so that the database can
 * sort and search by it. `kind` is a guess for players without a visit: a hornet is whoever only has the life of a hornet.
 */
const LATER_COLUMNS = [
  'points INTEGER',
  'week INTEGER',
  'week_points INTEGER',
  'name TEXT',
  'kind INTEGER',
  'child INTEGER',
];
const RANKING_INDEXES =
  'CREATE INDEX IF NOT EXISTS ppoints ON players(points);CREATE INDEX IF NOT EXISTS pweek ON players(week,week_points);';

/** `player` is the id in the other table, `network` a code (see moderation.ts); each can be empty. until 0: for good. */
const BANS =
  'CREATE TABLE IF NOT EXISTS bans(id INTEGER PRIMARY KEY AUTOINCREMENT,player TEXT,network TEXT,name TEXT,reason TEXT,at INTEGER,until INTEGER);';
/** Children and banned players are in no ranking. */
const IS_RANKED = 'child IS NOT 1 AND id NOT IN (SELECT player FROM bans)';
const IN_FORCE = '(until=0 OR until>:now)';
const BAN_COLUMNS = 'id,name,reason,at,until,player,network';

/** The column to sort by, and which rows belong to the board. */
const BOARDS: Record<Period, { points: string; condition: string }> = {
  all: { points: 'points', condition: `points>=:min AND :week=:week AND ${IS_RANKED}` },
  week: { points: 'week_points', condition: `week=:week AND week_points>=:min AND ${IS_RANKED}` },
};

export interface NewBan extends Pick<Ban, 'name' | 'reason' | 'at' | 'until'> {
  player: string;
  network: string;
}

export interface RankedProfile {
  /** of the account */
  id: string;
  profile: Profile;
}

/** What is remembered about a player. Stored as JSON: the names of the fields must not change. */
export interface Profile {
  name: string;
  bee: SavedLife | null;
  hornet: SavedLife | null;
  meta: ProfileMeta;
}

interface ProfileMeta extends SharedLegacy {
  /** the profile of a child (see game/children.ts) */
  child?: 1;
  /** number of finished lives */
  lives: number;
  /** the greatest age reached, in bee days */
  best: number;
  /** the best results of all finished lives */
  records?: Results;
  /** the best flight through each course of the race, by its number */
  races?: Record<number, RaceRecord>;
  /** what the last life of each side leaves to the next one (see legacy.ts) */
  legacies?: Legacies;
  /** what lasts through all lives (see lineage.ts) */
  lineage?: StoredLineage;
  /** seconds in the game, in all lives together (see game/played-time.ts) */
  time?: number;
  /** the player has been told how to keep the account */
  offered?: 1;
  /** finished lessons, as bits: 1 those of the bee, 2 those of the hornet */
  taught?: number;
  /** how the player found the game the very first time, with the moment in ms since 1970 */
  from?: AdminArrival & { at: number };
  /** last visit, in seconds since 1970 */
  seen: number;
  /** code of the link that invites friends */
  inv: string;
  /** points for the ranking */
  tally?: Tallies;
  /** the party of the player and when it was last seen in it, ms since 1970 (see game/party.ts) */
  party?: { id: string; kind: number; at: number; since?: number; shares?: boolean } | null;
  /** names the player in the lists of others (see game/friends.ts) */
  key?: string;
  friends?: StoredFriend[];
  /** until when the player cannot write in the chat, ms since 1970 */
  muted?: number;
  /** the player has accepted the rules of the chat */
  chat?: ChatAnswer;
  /** how the player likes to play, as the page has sent it (ms since 1970); see client/src/game/settings-sync.ts */
  settings?: { at: number; v: object };
  /** names that the admin has taken away from the player (see game/naming.ts) */
  taken?: string[];
  /** who can invite the player to a party; without a choice everyone can */
  inviters?: Inviters;
  /** where the player was when the server restarted or the connection was lost at home */
  at?: { t: number; kind: number; body: Record<string, number> } | null;
}

const readBan = (row: Record<string, unknown>): Ban => ({
  id: Number(row.id),
  name: String(row.name),
  reason: String(row.reason),
  at: Number(row.at),
  until: Number(row.until),
  hasPlayer: !!row.player,
  hasNetwork: !!row.network,
});

export class Store {
  readonly accounts: Accounts;
  readonly keys: Keys;
  readonly visits: Visits;
  readonly album: Album;
  readonly bonds: BondTable;
  readonly families: FamilyTable;
  readonly hall: Hall;
  readonly reports: ReportTable;
  readonly logins: LoginTable;
  private readonly erased: ErasedAccounts;
  private db: DatabaseSync;
  constructor(file: string) {
    const isInMemory = file === ':memory:';
    if (!isInMemory) mkdirSync(dirname(file), { recursive: true });
    this.erased = new ErasedAccounts(isInMemory ? '' : `${file}.erased`);
    this.db = new DatabaseSync(file);
    const parts = [
      VISITS_SCHEMA,
      KEYS_SCHEMA,
      ALBUM_SCHEMA,
      BONDS_SCHEMA,
      FAMILIES_SCHEMA,
      HALL_SCHEMA,
      REPORTS_SCHEMA,
      LOGINS_SCHEMA,
    ];
    this.db.exec(SCHEMA + BANS + parts.join(''));
    this.addColumns();
    this.accounts = new Accounts(this.db);
    this.keys = new Keys(this.db);
    this.visits = new Visits(this.db);
    this.album = new Album(this.db);
    this.bonds = new BondTable(this.db);
    this.families = new FamilyTable(this.db);
    this.hall = new Hall(this.db);
    this.reports = new ReportTable(this.db);
    this.logins = new LoginTable(this.db);
  }

  /** Brings a database from the time before the later columns up to date. */
  private addColumns() {
    const known = new Set(
      this.db
        .prepare('PRAGMA table_info(players)')
        .all()
        .map((column) => column.name),
    );
    for (const column of LATER_COLUMNS) {
      if (!known.has(column.split(' ')[0]!)) this.db.exec(`ALTER TABLE players ADD COLUMN ${column}`);
    }
    this.db.exec(RANKING_INDEXES);
    this.db.exec(
      `UPDATE players SET name=json_extract(data,'$.name'),
       kind=json_extract(data,'$.bee') IS NULL AND json_extract(data,'$.hornet') IS NOT NULL WHERE name IS NULL`,
    );
    const unranked = this.db.prepare('SELECT id,data FROM players WHERE points IS NULL').all();
    const update = this.db.prepare('UPDATE players SET data=?,points=?,week=?,week_points=? WHERE id=?');
    for (const { id, data } of unranked as { id: string; data: string }[]) {
      const profile = JSON.parse(data) as Profile;
      if (!profile.meta.tally) tallyFromLives(profile);
      const { all, week, no } = talliesOf(profile);
      update.run(JSON.stringify(profile), pointsOf(all), no, pointsOf(week), id);
    }
  }

  /** The code in the link with which a player invites others. */
  invite() {
    return randomCode(INVITE_LENGTH);
  }

  /** The profile of an account. */
  get(id: string): Profile | null {
    const row = this.db.prepare('SELECT data FROM players WHERE id=?').get(id) as { data: string } | undefined;
    return row ? JSON.parse(row.data) : null;
  }
  /** Whom a key belongs to, for the list of the people who play in a browser. */
  holderOf(key: string): KeyHolder {
    const profile = this.get(this.keys.accountOf(key));
    return { key, name: profile?.name ?? '', child: profile?.meta.child };
  }
  put(id: string, profile: Profile) {
    const { all, week, no } = storedTallies(profile);
    this.db
      .prepare(
        `INSERT INTO players(id,updated,data,points,week,week_points,name,kind,child) VALUES(?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,data=excluded.data,
         points=excluded.points,week=excluded.week,week_points=excluded.week_points,
         name=excluded.name,kind=excluded.kind,child=excluded.child`,
      )
      .run(
        id,
        Date.now(),
        JSON.stringify(profile),
        pointsOf(all),
        no,
        pointsOf(week),
        profile.name,
        !profile.bee && profile.hornet ? Kind.hornet : Kind.bee,
        profile.meta.child ?? 0,
      );
  }

  /**
   * Deletes an account and everything in the other tables that tells of its player. `key`: see keyOf() in game/friends.ts.
   * A ban of the network stays in force, without the name.
   */
  erase(id: string, key = '') {
    this.db.exec('BEGIN');
    try {
      this.db.prepare('DELETE FROM players WHERE id=?').run(id);
      this.db.prepare(`DELETE FROM bans WHERE player=? AND network=''`).run(id);
      this.db.prepare(`UPDATE bans SET player='',name='' WHERE player=?`).run(id);
      const { keys, visits, album, bonds, families, hall, reports, logins } = this;
      for (const table of [keys, visits, album, bonds, families, hall, reports, logins]) table.erase(id);
      if (key) {
        this.accounts.forgetPlayer(key);
        this.album.forgetKiller(key);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    this.erased.add(id);
  }
  /** Somebody has brought a backup back: whoever was deleted since then is deleted again. */
  private eraseAgain() {
    for (const id of this.erased.ids()) {
      const profile = this.get(id);
      if (profile) this.erase(id, profile.meta.key);
    }
  }

  // ---- ranking ----
  /** The players with the most points, best first. */
  best(period: Period, week: number, min: number, limit: number): RankedProfile[] {
    const { points, condition } = BOARDS[period];
    const rows = this.db
      .prepare(`SELECT id,data FROM players WHERE ${condition} ORDER BY ${points} DESC,updated LIMIT :limit`)
      .all({ week, min, limit }) as { id: string; data: string }[];
    return rows.map(({ id, data }) => ({ id, profile: JSON.parse(data) }));
  }
  /** Everybody who has a place in a week, best first. */
  finishersOf(week: number, min: number): { id: string; points: number }[] {
    const { points, condition } = BOARDS.week;
    return this.db
      .prepare(`SELECT id,${points} AS points FROM players WHERE ${condition} ORDER BY ${points} DESC,updated`)
      .all({ week, min })
      .map((row) => ({ id: String(row.id), points: Number(row.points) }));
  }
  countRanked(period: Period, week: number, min: number): number {
    const { condition } = BOARDS[period];
    const row = this.db.prepare(`SELECT COUNT(*) AS n FROM players WHERE ${condition}`).get({ week, min });
    return Number(row!.n);
  }
  /** Where a player stands, and who is right ahead (for the leader: right behind). Null for an unknown account and for a child. */
  standing(id: string, period: Period, week: number, min: number): Standing | null {
    const { points } = BOARDS[period];
    const own = this.db.prepare('SELECT points,week,week_points,child FROM players WHERE id=?').get(id);
    if (!own || own.child) return null;
    const isCurrent = period === 'all' || own.week === week;
    const mine = isCurrent ? Number(own[points]) : 0;
    const place = this.placeOf(mine, period, week, min);
    const rival = this.next(place > 1 ? 'ahead' : 'behind', { id, points: mine }, period, week, min);
    return {
      place: mine >= min ? place : 0,
      points: mine,
      rival: rival && { name: rival.profile.name, points: rival.points },
    };
  }
  /** The place that goes with a number of points: one more than there are players with more. */
  placeOf(mine: number, period: Period, week: number, min: number): number {
    const { points, condition } = BOARDS[period];
    const row = this.db
      .prepare(`SELECT COUNT(*) AS n FROM players WHERE ${condition} AND ${points}>:mine`)
      .get({ week, min, mine })!;
    return Number(row.n) + 1;
  }
  /** The player right ahead of someone, or right behind. Someone with the same number of points is behind. */
  next(
    side: 'ahead' | 'behind',
    { id, points: mine }: { id: string; points: number },
    period: Period,
    week: number,
    min: number,
  ): (RankedProfile & { points: number }) | null {
    const { points, condition } = BOARDS[period];
    const [compare, order] = side === 'ahead' ? ['>', 'ASC'] : ['<=', 'DESC'];
    const row = this.db
      .prepare(
        `SELECT id,data,${points} AS points FROM players
         WHERE ${condition} AND ${points}${compare}:mine AND id<>:id ORDER BY ${points} ${order} LIMIT 1`,
      )
      .get({ week, min, mine, id }) as { id: string; data: string; points: number } | undefined;
    return row ? { id: row.id, points: row.points, profile: JSON.parse(row.data) } : null;
  }

  // ---- bans ----
  addBan({ player, network, name, reason, at, until }: NewBan) {
    this.db
      .prepare('INSERT INTO bans(player,network,name,reason,at,until) VALUES(?,?,?,?,?,?)')
      .run(player, network, name, reason, at, until);
  }
  removeBan(id: number): boolean {
    return Number(this.db.prepare('DELETE FROM bans WHERE id=?').run(id).changes) > 0;
  }
  removeOldBans(now: number) {
    this.db.prepare('DELETE FROM bans WHERE until>0 AND until<=?').run(now);
  }
  /** The bans in force, newest first. */
  bans(): Ban[] {
    const now = Date.now();
    return this.db
      .prepare(`SELECT ${BAN_COLUMNS} FROM bans WHERE ${IN_FORCE} ORDER BY id DESC`)
      .all({ now })
      .map(readBan);
  }
  /** The ban of an account or a network that lasts longest. */
  findBan(what: 'player' | 'network', key: string): Ban | null {
    const row = this.db
      .prepare(
        `SELECT ${BAN_COLUMNS} FROM bans WHERE ${what}=:key AND ${IN_FORCE} ORDER BY until=0 DESC,until DESC LIMIT 1`,
      )
      .get({ key, now: Date.now() });
    return row ? readBan(row) : null;
  }

  /** A stored part of the world, as it was given to setWorld. The caller knows its shape. */
  world<Value>(key: string): Value | null {
    const row = this.db.prepare('SELECT v FROM world WHERE k=?').get(key) as { v: string } | undefined;
    return row ? JSON.parse(row.v) : null;
  }
  setWorld(key: string, value: unknown) {
    this.db
      .prepare('INSERT INTO world(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v')
      .run(key, JSON.stringify(value));
  }

  /**
   * Deletes the accounts of people who only had a short look and never came back, so that personal data does not pile
   * up. Whoever has finished a life or has points finds everything again, however long it takes.
   */
  prune(days = ACCOUNT_DAYS) {
    this.eraseAgain();
    this.db
      .prepare(
        `DELETE FROM players WHERE updated<? AND COALESCE(points,0)<?
         AND COALESCE(json_extract(data,'$.meta.lives'),0)=0`,
      )
      .run(Date.now() - days * DAY_MS, MIN_POINTS);
    this.keys.removeOldCodes();
    this.keys.removeOrphans();
    this.visits.removeOld();
    this.visits.removeOrphans();
    this.album.removeOrphans();
    this.bonds.removeOrphans();
    this.families.removeOrphans();
    this.hall.removeOrphans();
    this.reports.removeOld();
    this.reports.removeOrphans();
    this.logins.removeOrphans();
  }
  /** Makes a consistent copy while running. The newest `keep` copies stay; other files in the directory are not touched. */
  backup(directory: string, keep = KEPT_BACKUPS): string {
    mkdirSync(directory, { recursive: true });
    const timestamp = new Date().toISOString().replace(/\D/g, '').slice(0, 17);
    const file = join(directory, `colonyte-${timestamp}.db`);
    this.db.prepare('VACUUM INTO ?').run(file);
    const outdated = readdirSync(directory)
      .filter((name) => BACKUP_FILE.test(name))
      .sort()
      .slice(0, -keep);
    for (const name of outdated) rmSync(join(directory, name));
    return file;
  }
  close() {
    this.db.close();
  }
}
