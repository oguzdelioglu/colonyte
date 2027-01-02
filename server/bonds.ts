// The stored bonds between the accounts of players who play together, see shared/bond.ts. Every pair has one row.
import type { DatabaseSync } from 'node:sqlite';
import type { Tales } from '../shared/adventures.ts';
import type { Contest } from '../shared/joint.ts';

/** `more`: see BondMore, as JSON. */
export const BONDS_SCHEMA =
  'CREATE TABLE IF NOT EXISTS bonds(a TEXT,b TEXT,points REAL,seconds REAL,tasks INTEGER,relay INTEGER,since INTEGER,seen INTEGER,asked INTEGER,more TEXT,PRIMARY KEY(a,b)) WITHOUT ROWID;CREATE INDEX IF NOT EXISTS bother ON bonds(b);';

/** What else the two have from playing with each other. Stored as JSON: the names of the fields must not change. */
export interface BondMore {
  /** contests that each of them has won, in the order of the pair */
  wins?: Partial<Record<Contest, readonly [a: number, b: number]>>;
  /** how far the two are in the adventures */
  tales?: Tales;
}

export interface Bond {
  points: number;
  /** time side by side */
  seconds: number;
  /** tasks finished together */
  tasks: number;
  /** best time of a relay race, in ms; 0: none yet */
  relay: number;
  /** when it began and when the two were last together, in seconds since 1970 */
  since: number;
  seen: number;
  /** how often the two were asked whether they want to be a family (see game/family.ts) */
  asked: number;
  more: BondMore;
}

/** Two accounts in the order of the table. */
export type Pair = readonly [a: string, b: string];
export const pairOf = (one: string, other: string): Pair => (one < other ? [one, other] : [other, one]);

export class BondTable {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
    // the table of an older database has no column for the rest
    const columns = db.prepare('PRAGMA table_info(bonds)').all();
    if (!columns.some(({ name }) => name === 'more')) db.exec('ALTER TABLE bonds ADD COLUMN more TEXT');
  }

  get(pair: Pair): Bond | null {
    const row = this.db.prepare('SELECT * FROM bonds WHERE a=? AND b=?').get(...pair);
    return row ? readBond(row) : null;
  }

  put(pair: Pair, { points, seconds, tasks, relay, since, seen, asked, more }: Bond) {
    this.db
      .prepare(
        `INSERT INTO bonds(a,b,points,seconds,tasks,relay,since,seen,asked,more) VALUES(?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(a,b) DO UPDATE SET points=excluded.points,seconds=excluded.seconds,tasks=excluded.tasks,
         relay=excluded.relay,since=excluded.since,seen=excluded.seen,asked=excluded.asked,more=excluded.more`,
      )
      .run(...pair, points, seconds, tasks, relay, since, seen, asked, JSON.stringify(more));
  }

  /** The bonds of an account, the strongest first. */
  of(account: string): (Bond & { other: string })[] {
    return this.db
      .prepare('SELECT * FROM bonds WHERE a=:account OR b=:account ORDER BY points DESC')
      .all({ account })
      .map((row) => ({ ...readBond(row), other: String(row.a === account ? row.b : row.a) }));
  }

  erase(account: string) {
    this.db.prepare('DELETE FROM bonds WHERE a=:account OR b=:account').run({ account });
  }

  removeOrphans() {
    this.db.exec('DELETE FROM bonds WHERE a NOT IN (SELECT id FROM players) OR b NOT IN (SELECT id FROM players)');
  }
}

const readBond = (row: Record<string, unknown>): Bond => ({
  points: Number(row.points),
  seconds: Number(row.seconds),
  tasks: Number(row.tasks),
  relay: Number(row.relay),
  since: Number(row.since),
  seen: Number(row.seen),
  asked: Number(row.asked),
  more: row.more ? (JSON.parse(String(row.more)) as BondMore) : {},
});
