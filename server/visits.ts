// When each player was in the game and from where, for the admin page. Rows are deleted after a month: they hold
// addresses, which are personal data.
import type { DatabaseSync } from 'node:sqlite';
import { VISIT_DAYS } from '../shared/admin.ts';

export const VISITS_SCHEMA =
  'CREATE TABLE IF NOT EXISTS visits(id INTEGER PRIMARY KEY AUTOINCREMENT,player TEXT,start INTEGER,until INTEGER,ip TEXT,country TEXT,device TEXT,lang TEXT,kind INTEGER);CREATE INDEX IF NOT EXISTS vplayer ON visits(player,id);CREATE INDEX IF NOT EXISTS vuntil ON visits(until);CREATE INDEX IF NOT EXISTS vip ON visits(ip);';

/** Somebody who comes back this soon, from the same place, has not really been away. */
const PAUSE_MS = 180_000;
const DAY_MS = 86400000;
const COLUMNS = 'start,until,ip,country,device,lang,kind';

/** Where a player came from, and as what. */
export interface VisitOrigin {
  ip: string;
  country: string;
  device: string;
  lang: string;
  kind: number;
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
});

export class Visits {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  /** A player has joined. Returns the number of the visit, which can be the one from before a short pause. */
  begin(player: string, { ip, country, device, lang, kind }: VisitOrigin, now = Date.now()): number {
    const last = this.db
      .prepare(`SELECT id,${COLUMNS} FROM visits WHERE player=? ORDER BY id DESC LIMIT 1`)
      .get(player);
    if (last && last.ip === ip && last.kind === kind && now - Number(last.until) < PAUSE_MS) {
      this.extend(Number(last.id), now);
      return Number(last.id);
    }
    const { lastInsertRowid } = this.db
      .prepare(`INSERT INTO visits(player,${COLUMNS}) VALUES(?,?,?,?,?,?,?,?)`)
      .run(player, now, now, ip, country, device, lang, kind);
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
         WHERE ip IN (SELECT ip FROM visits WHERE player=:player) AND player<>:player
         GROUP BY player ORDER BY last DESC LIMIT :limit`,
      )
      .all({ player, limit })
      .map((row) => String(row.player));
  }

  /** The player has a new key. */
  move(from: string, to: string) {
    this.db.prepare('UPDATE visits SET player=? WHERE player=?').run(to, from);
  }
  /** Deletes what is too old, and what belongs to deleted players. */
  removeOld(now = Date.now()) {
    this.db.prepare('DELETE FROM visits WHERE until<?').run(now - VISIT_DAYS * DAY_MS);
  }
  removeOrphans() {
    this.db.exec('DELETE FROM visits WHERE player NOT IN (SELECT id FROM players)');
  }
}
