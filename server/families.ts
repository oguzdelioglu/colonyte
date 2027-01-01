// The stored families: who belongs to which one, what they have earned together, and their chronicle. The rules are in
// shared/family.ts.
import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  CHRONICLE,
  type ChronicleKind,
  type ChronicleLine,
  MIN_FAMILY_POINTS,
  RANKED_FAMILY_SIZE,
  type Seal,
} from '../shared/family.ts';
import type { FamilyGoal } from '../shared/goals.ts';

export const FAMILIES_SCHEMA = `
CREATE TABLE IF NOT EXISTS families(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT,emblem INTEGER,color INTEGER,corner INTEGER,founded INTEGER,points REAL,week INTEGER,week_points REAL,goal TEXT,reporters TEXT,taken TEXT);
CREATE INDEX IF NOT EXISTS fweek ON families(week,week_points);
CREATE TABLE IF NOT EXISTS family_members(account TEXT PRIMARY KEY,family INTEGER,n INTEGER,kind INTEGER,joined INTEGER,seen INTEGER,points REAL,week_points REAL,share REAL) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS fmember ON family_members(family);
CREATE TABLE IF NOT EXISTS family_log(id INTEGER PRIMARY KEY AUTOINCREMENT,family INTEGER,at INTEGER,kind TEXT,account TEXT,who TEXT,n INTEGER,what TEXT);
CREATE INDEX IF NOT EXISTS flog ON family_log(family,id);`;

export interface Member {
  account: string;
  /** number within the family */
  n: number;
  /** see `Kind`: what the member was last */
  kind: number;
  /** seconds since 1970 */
  joined: number;
  seen: number;
  points: number;
  /** points, and what was done for the goal, in the week of the family */
  weekPoints: number;
  share: number;
}

export interface Family extends Seal {
  id: number;
  name: string;
  corner: number;
  /** seconds since 1970 */
  founded: number;
  points: number;
  /** number of the week that `weekPoints`, the goal and the shares belong to */
  week: number;
  weekPoints: number;
  /** null: not chosen yet */
  goal: FamilyGoal | null;
  /** accounts that have reported the name */
  reporters: string[];
  /** names that the admin has taken away from it, see nameKey() in names.ts */
  taken: string[];
  /** The one who has been in it for the longest time is the first, and the head of the family. */
  members: Member[];
}

/** A family on the board: without its members, but with their number. */
export type RankedRow = Omit<Family, 'members'> & { size: number };

const ON_BOARD = `week=:week AND week_points>=${MIN_FAMILY_POINTS}
  AND (SELECT COUNT(*) FROM family_members m WHERE m.family=families.id)>=${RANKED_FAMILY_SIZE}`;
const WITH_SIZE = 'SELECT *,(SELECT COUNT(*) FROM family_members m WHERE m.family=families.id) AS size FROM families';
/** A visit that begins so soon after the last one continues its line in the chronicle, in seconds. */
const SAME_VISIT = 3 * 3600;

export class FamilyTable {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  /** The number of the family of an account, or 0. */
  idOf(account: string): number {
    return Number(this.db.prepare('SELECT family FROM family_members WHERE account=?').get(account)?.family ?? 0);
  }

  get(id: number): Family | null {
    const row = this.db.prepare('SELECT * FROM families WHERE id=?').get(id);
    if (!row) return null;
    const members = this.db.prepare('SELECT * FROM family_members WHERE family=? ORDER BY joined,n').all(id);
    return { ...readFamily(row), members: members.map(readMember) };
  }

  /** Stores a new family without members, and gives it its number. */
  found(family: Omit<Family, 'id' | 'members'>): Family {
    const { lastInsertRowid } = this.db.prepare('INSERT INTO families(name) VALUES(?)').run(family.name);
    const founded = { ...family, id: Number(lastInsertRowid), members: [] };
    this.put(founded);
    return founded;
  }

  put(family: Family) {
    const { id, name, emblem, color, corner, founded, points, week, weekPoints, goal, reporters, taken } = family;
    this.db
      .prepare(
        `UPDATE families SET name=?,emblem=?,color=?,corner=?,founded=?,points=?,week=?,week_points=?,goal=?,reporters=?,
         taken=? WHERE id=?`,
      )
      .run(
        name,
        emblem,
        color,
        corner,
        founded,
        points,
        week,
        weekPoints,
        JSON.stringify(goal),
        JSON.stringify(reporters),
        JSON.stringify(taken),
        id,
      );
    for (const member of family.members) this.putMember(id, member);
  }

  private putMember(family: number, { account, n, kind, joined, seen, points, weekPoints, share }: Member) {
    this.db
      .prepare(
        `INSERT INTO family_members(account,family,n,kind,joined,seen,points,week_points,share) VALUES(?,?,?,?,?,?,?,?,?)
         ON CONFLICT(account) DO UPDATE SET family=excluded.family,n=excluded.n,kind=excluded.kind,
         joined=excluded.joined,seen=excluded.seen,points=excluded.points,week_points=excluded.week_points,
         share=excluded.share`,
      )
      .run(account, family, n, kind, joined, seen, points, weekPoints, share);
  }

  dropMember(account: string) {
    this.db.prepare('DELETE FROM family_members WHERE account=?').run(account);
  }

  delete(id: number) {
    for (const table of ['family_members', 'family_log']) {
      this.db.prepare(`DELETE FROM ${table} WHERE family=?`).run(id);
    }
    this.db.prepare('DELETE FROM families WHERE id=?').run(id);
  }

  /** How many families have each corner. */
  corners(): Map<number, number> {
    const rows = this.db.prepare('SELECT corner,COUNT(*) AS n FROM families GROUP BY corner').all();
    return new Map(rows.map(({ corner, n }) => [Number(corner), Number(n)]));
  }

  // ---- chronicle ----

  /** Adds a line about a member, or about all of them: then `account` is ''. Several short visits of a member become one. */
  tell(family: number, account: string, { at, k, by, n, what }: ChronicleLine) {
    if (k === 'played') {
      const last = this.db
        .prepare(
          'SELECT id,n FROM family_log WHERE family=? AND kind=? AND account=? AND at>? ORDER BY id DESC LIMIT 1',
        )
        .get(family, k, account, at - SAME_VISIT);
      if (last) {
        this.db.prepare('UPDATE family_log SET n=?,at=?,who=? WHERE id=?').run(Number(last.n) + n, at, by, last.id!);
        return;
      }
    }
    this.db
      .prepare('INSERT INTO family_log(family,at,kind,account,who,n,what) VALUES(?,?,?,?,?,?,?)')
      .run(family, at, k, account, by, n, what);
    this.db
      .prepare(
        `DELETE FROM family_log WHERE family=:family
         AND id<=(SELECT id FROM family_log WHERE family=:family ORDER BY id DESC LIMIT 1 OFFSET ${CHRONICLE.kept})`,
      )
      .run({ family });
  }

  /** The lines since a moment, the latest first. */
  chronicle(family: number, since = 0, limit: number = CHRONICLE.kept): ChronicleLine[] {
    return this.db
      .prepare('SELECT * FROM family_log WHERE family=? AND at>=? ORDER BY at DESC,id DESC LIMIT ?')
      .all(family, since, limit)
      .map((row) => ({
        at: Number(row.at),
        k: String(row.kind) as ChronicleKind,
        by: String(row.who),
        n: Number(row.n),
        what: String(row.what),
      }));
  }

  // ---- the board of the week ----

  best(week: number, limit: number): RankedRow[] {
    return this.db
      .prepare(`${WITH_SIZE} WHERE ${ON_BOARD} ORDER BY week_points DESC,id LIMIT :limit`)
      .all({ week, limit })
      .map(readRow);
  }
  countRanked(week: number): number {
    return Number(this.db.prepare(`SELECT COUNT(*) AS n FROM families WHERE ${ON_BOARD}`).get({ week })!.n);
  }
  /** The place that goes with a number of points. */
  placeOf(points: number, week: number): number {
    const ahead = this.db
      .prepare(`SELECT COUNT(*) AS n FROM families WHERE ${ON_BOARD} AND week_points>:points`)
      .get({ week, points })!;
    return Number(ahead.n) + 1;
  }

  // ---- for the admin page ----

  count(): number {
    return Number(this.db.prepare('SELECT COUNT(*) AS n FROM families').get()!.n);
  }
  /** Those with reports first, then the ones with the most points. */
  list(limit: number): RankedRow[] {
    return this.db
      .prepare(`${WITH_SIZE} ORDER BY json_array_length(reporters) DESC,points DESC,id LIMIT ?`)
      .all(limit)
      .map(readRow);
  }

  /** Everything that tells of a member. What it has reported stays reported, but nobody knows any more by whom. */
  erase(account: string) {
    for (const table of ['family_members', 'family_log'])
      this.db.prepare(`DELETE FROM ${table} WHERE account=?`).run(account);
    this.db
      .prepare(
        `UPDATE families SET reporters=(SELECT json_group_array(CASE value WHEN :account THEN :nobody ELSE value END)
         FROM json_each(reporters)) WHERE instr(reporters,:account)>0`,
      )
      .run({ account, nobody: nobody() });
  }

  /** Forgets the members whose account was deleted, and families without a member. */
  removeOrphans() {
    this.db.exec(
      `DELETE FROM family_members WHERE account NOT IN (SELECT id FROM players);
       DELETE FROM families WHERE id NOT IN (SELECT family FROM family_members);
       DELETE FROM family_log WHERE family NOT IN (SELECT id FROM families);`,
    );
  }
}

/** Stands for a player who is not known any more: reports are counted by their number. */
export const nobody = () => `?${randomBytes(6).toString('hex')}`;

const readFamily = (row: Record<string, unknown>): Omit<Family, 'members'> => ({
  id: Number(row.id),
  name: String(row.name),
  emblem: Number(row.emblem),
  color: Number(row.color),
  corner: Number(row.corner),
  founded: Number(row.founded),
  points: Number(row.points),
  week: Number(row.week),
  weekPoints: Number(row.week_points),
  goal: JSON.parse(String(row.goal)),
  reporters: JSON.parse(String(row.reporters)),
  taken: JSON.parse(String(row.taken)),
});
const readRow = (row: Record<string, unknown>): RankedRow => ({ ...readFamily(row), size: Number(row.size) });

const readMember = (row: Record<string, unknown>): Member => ({
  account: String(row.account),
  n: Number(row.n),
  kind: Number(row.kind),
  joined: Number(row.joined),
  seen: Number(row.seen),
  points: Number(row.points),
  weekPoints: Number(row.week_points),
  share: Number(row.share),
});
