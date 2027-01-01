// When each player was in the game and from where, for the admin page. Rows are deleted after a month: they hold
// addresses, which are personal data.
import type { DatabaseSync } from 'node:sqlite';
import type { AdminSource } from '../shared/admin.ts';
import { VISIT_DAYS } from '../shared/retention.ts';

export const VISITS_SCHEMA =
  'CREATE TABLE IF NOT EXISTS visits(id INTEGER PRIMARY KEY AUTOINCREMENT,player TEXT,start INTEGER,until INTEGER,ip TEXT,country TEXT,device TEXT,lang TEXT,kind INTEGER);CREATE INDEX IF NOT EXISTS vplayer ON visits(player,id);CREATE INDEX IF NOT EXISTS vuntil ON visits(until);CREATE INDEX IF NOT EXISTS vip ON visits(ip);';

/** Somebody who comes back this soon, from the same place, has not really been away. */
const PAUSE_MS = 180_000;
const DAY_MS = 86400000;
const COLUMNS = 'start,until,ip,country,device,lang,kind,source,referrer,campaign,invited';
/** Columns that came later. Visits from before have the value ''. */
const LATER_COLUMNS = [
  `source TEXT DEFAULT ''`,
  `referrer TEXT DEFAULT ''`,
  `campaign TEXT DEFAULT ''`,
  'invited INTEGER DEFAULT 0',
];
const PAGES_SHOWN = 3;

/** Where a player came from, and as what. */
export interface VisitOrigin {
  /** '' for a child: nobody has to know */
  ip: string;
  country: string;
  device: string;
  lang: string;
  kind: number;
  /** see shared/sources.ts */
  source: string;
  referrer: string;
  campaign: string;
  invited: boolean;
}
export interface Visit extends VisitOrigin {
  /** ms since 1970 */
  start: number;
  /** ms since 1970; for somebody who is still here the moment when this was last stored */
  until: number;
}

const readVisit = (row: Record<string, unknown>): Visit => ({
  start: Number(row.start),
  until: Number(row.until),
  ip: String(row.ip),
  country: String(row.country),
  device: String(row.device),
  lang: String(row.lang),
  kind: Number(row.kind),
  source: String(row.source ?? ''),
  referrer: String(row.referrer ?? ''),
  campaign: String(row.campaign ?? ''),
  invited: !!row.invited,
});

export class Visits {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
    const known = new Set(
      db
        .prepare('PRAGMA table_info(visits)')
        .all()
        .map(({ name }) => name),
    );
    for (const column of LATER_COLUMNS)
      if (!known.has(column.split(' ')[0]!)) db.exec(`ALTER TABLE visits ADD COLUMN ${column}`);
  }

  /** A player has joined. Returns the number of the visit, which can be the one from before a short pause. */
  begin(player: string, origin: VisitOrigin, now = Date.now()): number {
    const { ip, country, device, lang, kind, source, referrer, campaign, invited } = origin;
    const last = this.db
      .prepare(`SELECT id,${COLUMNS} FROM visits WHERE player=? ORDER BY id DESC LIMIT 1`)
      .get(player);
    if (last && last.ip === ip && last.kind === kind && now - Number(last.until) < PAUSE_MS) {
      this.extend(Number(last.id), now);
      return Number(last.id);
    }
    const { lastInsertRowid } = this.db
      .prepare(`INSERT INTO visits(player,${COLUMNS}) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(player, now, now, ip, country, device, lang, kind, source, referrer, campaign, invited ? 1 : 0);
    return Number(lastInsertRowid);
  }
  /** The player is still here. */
  extend(id: number, now = Date.now()) {
    this.db.prepare('UPDATE visits SET until=? WHERE id=?').run(now, id);
  }

  /** The visits of a player, newest first. */
  of(player: string, limit: number): Visit[] {
    return this.db
      .prepare(`SELECT ${COLUMNS} FROM visits WHERE player=? ORDER BY id DESC LIMIT ?`)
      .all(player, limit)
      .map(readVisit);
  }
  /** How often and how long a player was here in the last month. */
  sumOf(player: string): { visits: number; seconds: number } {
    const row = this.db
      .prepare('SELECT COUNT(*) AS visits,COALESCE(SUM(until-start),0) AS ms FROM visits WHERE player=?')
      .get(player)!;
    return { visits: Number(row.visits), seconds: Math.round(Number(row.ms) / 1000) };
  }
  /** Other accounts that came from one of the addresses of this player. */
  neighboursOf(player: string, limit: number): string[] {
    return this.db
      .prepare(
        `SELECT player,MAX(id) AS last FROM visits
         WHERE ip<>'' AND ip IN (SELECT ip FROM visits WHERE player=:player) AND player<>:player
         GROUP BY player ORDER BY last DESC LIMIT :limit`,
      )
      .all({ player, limit })
      .map((row) => String(row.player));
  }

  /** The sources of the last month with their players, those with the most first, and the pages that led here most often. */
  sources(): AdminSource[] {
    const pages = this.db.prepare(
      `SELECT referrer,COUNT(DISTINCT player) AS n FROM visits WHERE source=? AND referrer<>''
       GROUP BY referrer ORDER BY n DESC,referrer LIMIT ${PAGES_SHOWN}`,
    );
    return this.db
      .prepare(
        `SELECT source,COUNT(DISTINCT player) AS players,COUNT(*) AS visits,SUM(until-start) AS ms,
         (SELECT COUNT(*) FROM players WHERE json_extract(data,'$.meta.from.source')=v.source) AS firsts
         FROM visits v GROUP BY source ORDER BY players DESC,visits DESC`,
      )
      .all()
      .map((row) => ({
        source: String(row.source),
        players: Number(row.players),
        visits: Number(row.visits),
        firsts: Number(row.firsts),
        seconds: Math.round(Number(row.ms) / 1000),
        pages: pages.all(row.source!).map(({ referrer, n }) => ({ address: String(referrer), players: Number(n) })),
      }));
  }

  /** The visits of a player stay, but not where they came from. */
  forgetAddresses(player: string) {
    this.db.prepare(`UPDATE visits SET ip='' WHERE player=?`).run(player);
  }
  erase(player: string) {
    this.db.prepare('DELETE FROM visits WHERE player=?').run(player);
  }

  /** Deletes what is too old, and what belongs to deleted players. */
  removeOld(now = Date.now()) {
    this.db.prepare('DELETE FROM visits WHERE until<?').run(now - VISIT_DAYS * DAY_MS);
  }
  removeOrphans() {
    this.db.exec('DELETE FROM visits WHERE player NOT IN (SELECT id FROM players)');
  }
}
