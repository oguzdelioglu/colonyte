// The accounts as the admin page looks for them: with the last visit, filters and the number of hits.
import type { DatabaseSync } from 'node:sqlite';
import { ACCOUNT_STATUSES, type AccountQuery, type AccountSort, type AccountStatus } from '../shared/admin.ts';
import type { Profile } from './persist.ts';

export interface AccountRow {
  id: string;
  profile: Profile;
  /** ms since 1970 */
  updated: number;
  /** see `Kind`: what the player was last */
  kind: number;
  isBanned: boolean;
  /** of the last visit; '' when there was none in the last month */
  ip: string;
  country: string;
  device: string;
  lang: string;
  source: string;
  referrer: string;
  campaign: string;
  invited: boolean;
}

/** Without the profile itself: carrying it through the sorting would take most of the time. */
const ROWS = `SELECT p.id,p.updated,p.name,p.points,v.id AS visit,v.ip,v.country,v.device,v.lang,v.source,v.referrer,v.campaign,v.invited,COALESCE(v.kind,p.kind) AS kind,
  p.id IN (SELECT value FROM json_each(:online)) AS online,
  p.id IN (SELECT player FROM bans WHERE until=0 OR until>:now) AS banned
  FROM players p LEFT JOIN visits v ON v.id=(SELECT MAX(id) FROM visits WHERE player=p.id)`;
/** SQLite only ignores the case of plain letters. */
const MATCHES = `(:text='' OR name LIKE :pattern ESCAPE '\\' OR ip LIKE :start ESCAPE '\\')
  AND (:country='' OR country=:country) AND (:source='any' OR source=:source)`;
const STATUS: Record<AccountStatus, string> = {
  all: '1',
  online: 'online',
  offline: 'NOT online',
  banned: 'banned',
};
/** Those who are here keep their order as long as they stay. */
const ORDER: Record<AccountSort, string> = {
  seen: 'online DESC,CASE WHEN online THEN visit END DESC,updated DESC',
  points: 'points DESC,updated DESC',
};

/** Removes what a profile says about another player. Returns whether there was anything. */
export function forgetPlayerIn({ meta }: Profile, key: string): boolean {
  const { friends = [], legacies } = meta;
  const others = friends.filter((friend) => friend.key !== key);
  const cards = [legacies?.bee.card, legacies?.hornet.card].filter(
    (card) => (card as { key?: string } | null | undefined)?.key === key,
  );
  if (others.length === friends.length && !cards.length) return false;
  meta.friends = others;
  for (const card of cards) Object.assign(card as object, { by: '', key: '' });
  return true;
}

const readRow = (row: Record<string, unknown>, profile: Profile): AccountRow => ({
  id: String(row.id),
  profile,
  updated: Number(row.updated),
  kind: Number(row.kind),
  isBanned: !!row.banned,
  ip: String(row.ip ?? ''),
  country: String(row.country ?? ''),
  device: String(row.device ?? ''),
  lang: String(row.lang ?? ''),
  source: String(row.source ?? ''),
  referrer: String(row.referrer ?? ''),
  campaign: String(row.campaign ?? ''),
  invited: !!row.invited,
});

export class Accounts {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  count(): number {
    return Number(this.db.prepare('SELECT COUNT(*) AS n FROM players').get()!.n);
  }
  nameOf(id: string): string {
    const row = this.db.prepare('SELECT name FROM players WHERE id=?').get(id);
    return String(row?.name ?? '');
  }
  get(id: string): AccountRow | null {
    const row = this.db.prepare(`${ROWS} WHERE p.id=:id`).get({ id, online: '[]', now: Date.now() });
    return row ? readRow(row, this.profileOf(id)) : null;
  }

  /** The account of the player whom others know by this key, or ''. See keyOf() in game/friends.ts. */
  withKey(key: string): string {
    const row = this.db
      .prepare(`SELECT id FROM players WHERE instr(data,:text)>0 AND json_extract(data,'$.meta.key')=:key`)
      .get({ text: JSON.stringify(key), key });
    return String(row?.id ?? '');
  }

  /** Changes the profile of somebody who is not in the game. Returns whether the account exists. */
  change(id: string, edit: (profile: Profile) => void): boolean {
    if (!this.db.prepare('SELECT 1 FROM players WHERE id=?').get(id)) return false;
    const profile = this.profileOf(id);
    edit(profile);
    this.db.prepare('UPDATE players SET data=?,name=? WHERE id=?').run(JSON.stringify(profile), profile.name, id);
    return true;
  }

  /**
   * Takes a player who is deleted out of the lists of the others, and off the cards that wait to be read. `key`: see keyOf()
   * in game/friends.ts.
   */
  forgetPlayer(key: string) {
    const rows = this.db.prepare('SELECT id FROM players WHERE instr(data,?)>0').all(JSON.stringify(key));
    for (const { id } of rows) this.change(String(id), (profile) => forgetPlayerIn(profile, key));
  }

  private profileOf(id: string): Profile {
    return JSON.parse(String(this.db.prepare('SELECT data FROM players WHERE id=?').get(id)!.data));
  }

  /** `online`: ids of those who are connected. The counts tell what the other choices of status and kind would find. */
  find({ q, status, kind, country, source, sort, limit }: AccountQuery, online: readonly string[]) {
    const escaped = q.replace(/[\\%_]/g, '\\$&');
    const values = {
      text: q,
      pattern: `%${escaped}%`,
      start: `${escaped}%`,
      country,
      source,
      online: JSON.stringify(online),
      now: Date.now(),
    };
    const rows = this.db
      .prepare(
        `SELECT * FROM (${ROWS}) WHERE ${MATCHES} AND ${STATUS[status]} AND (:kind<0 OR kind=:kind) ORDER BY ${ORDER[sort]} LIMIT :limit`,
      )
      .all({ ...values, kind, limit });
    const groups = this.db
      .prepare(`SELECT kind,online,banned,COUNT(*) AS n FROM (${ROWS}) WHERE ${MATCHES} GROUP BY kind,online,banned`)
      .all(values);
    const counts: Record<AccountStatus, number> = { all: 0, online: 0, offline: 0, banned: 0 };
    const kinds = [0, 0];
    for (const group of groups) {
      const n = Number(group.n);
      const fits: Record<AccountStatus, boolean> = {
        all: true,
        online: !!group.online,
        offline: !group.online,
        banned: !!group.banned,
      };
      if (fits[status]) kinds[Number(group.kind)]! += n;
      if (kind < 0 || kind === group.kind) for (const one of ACCOUNT_STATUSES) if (fits[one]) counts[one] += n;
    }
    return { rows: rows.map((row) => readRow(row, this.profileOf(String(row.id)))), counts, kinds };
  }
  /** The countries of the last month, those with the most players first. */
  countries(): string[] {
    return this.db
      .prepare(`SELECT country FROM visits WHERE country<>'' GROUP BY country ORDER BY COUNT(DISTINCT player) DESC`)
      .all()
      .map((row) => String(row.country));
  }
}
