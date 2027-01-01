// The hall of fame: who has finished each week of the league, for players and for families, and each year of the colony.
// The best three stay for good, the other places until their players have had time to hear of them.
import type { DatabaseSync } from 'node:sqlite';
import type { Seal } from '../shared/family.ts';
import { BEST_PLACES, type Champion, type Contest, type Trophies, type YearFigures } from '../shared/results.ts';

export const HALL_SCHEMA = `
CREATE TABLE IF NOT EXISTS results(contest TEXT,no INTEGER,place INTEGER,id TEXT,kind INTEGER,points INTEGER,told INTEGER,PRIMARY KEY(contest,no,place)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS rid ON results(id);
CREATE TABLE IF NOT EXISTS years(no INTEGER PRIMARY KEY,at INTEGER,figures TEXT);`;

/** The families have a contest as well, the one of the week. */
type Row = Contest | 'family';
/** So many of the latest weeks or years keep all their places. */
const KEPT_IN_FULL: Record<Row, number> = { week: 4, family: 1, year: 12 };

/** Somebody who has a place. `id`: of the account or of the family. */
export interface Finisher {
  id: string;
  kind: number;
  points: number;
}
/** One of the best, with the name of today. */
interface BestRow extends Champion {
  no: number;
  id: string;
}

interface BestFamily extends Seal {
  no: number;
  points: number;
  name: string;
  /** how many players have found the name bad */
  reports: number;
}

export class Hall {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  /** Writes the places down, the best one first. */
  add(contest: Row, no: number, finishers: readonly Finisher[]) {
    const insert = this.db.prepare(
      'INSERT OR REPLACE INTO results(contest,no,place,id,kind,points,told) VALUES(?,?,?,?,?,?,0)',
    );
    // one transaction for all: there can be thousands of them
    this.db.exec('BEGIN');
    for (const [index, { id, kind, points }] of finishers.entries())
      insert.run(contest, no, index + 1, id, kind, Math.round(points));
    this.db
      .prepare(`DELETE FROM results WHERE contest=? AND no<=? AND place>${BEST_PLACES}`)
      .run(contest, no - KEPT_IN_FULL[contest]);
    this.db.exec('COMMIT');
  }

  // ---- one contest ----

  countPlaces(contest: Row, no: number): number {
    // not their number: a player who was deleted has left a gap
    const row = this.db.prepare('SELECT MAX(place) AS n FROM results WHERE contest=? AND no=?').get(contest, no);
    return Number(row!.n ?? 0);
  }
  placeOf(contest: Contest, no: number, id: string): { place: number; points: number } | null {
    const row = this.db
      .prepare('SELECT place,points FROM results WHERE contest=? AND no=? AND id=?')
      .get(contest, no, id);
    return row ? { place: Number(row.place), points: Number(row.points) } : null;
  }
  winnerOf(contest: Row, no: number): string {
    const row = this.db.prepare('SELECT id FROM results WHERE contest=? AND no=? AND place=1').get(contest, no);
    return row ? String(row.id) : '';
  }

  // ---- what a player has missed ----

  /** The latest contest with a place of this account that it has not heard of, or null. */
  untold(contest: Contest, id: string): number | null {
    const row = this.db
      .prepare('SELECT MAX(no) AS no FROM results WHERE contest=? AND id=? AND told=0')
      .get(contest, id);
    return row?.no == null ? null : Number(row.no);
  }
  /** The account has heard of everything up to now. */
  setTold(contest: Contest, id: string) {
    this.db.prepare('UPDATE results SET told=1 WHERE contest=? AND id=? AND told=0').run(contest, id);
  }

  // ---- the past ----

  /** The best ones of some contests, the latest contest first. Nobody who is banned is honoured. */
  best(contest: Contest, from: number, to = Number.MAX_SAFE_INTEGER): BestRow[] {
    return this.db
      .prepare(
        `SELECT r.no,r.place,r.id,r.kind,r.points,p.name FROM results r JOIN players p ON p.id=r.id
         WHERE r.contest=? AND r.no BETWEEN ? AND ? AND r.place<=${BEST_PLACES}
         AND r.id NOT IN (SELECT player FROM bans)
         ORDER BY r.no DESC,r.place`,
      )
      .all(contest, from, to)
      .map((row) => ({
        no: Number(row.no),
        place: Number(row.place),
        id: String(row.id),
        name: String(row.name),
        kind: Number(row.kind),
        points: Number(row.points),
      }));
  }
  /** The best family of each week, with the name and the seal of today. */
  bestFamilies(from: number): BestFamily[] {
    return this.db
      .prepare(
        `SELECT r.no,r.points,f.name,f.emblem,f.color,json_array_length(f.reporters) AS reports
         FROM results r JOIN families f ON f.id=CAST(r.id AS INTEGER)
         WHERE r.contest='family' AND r.no>=? AND r.place=1`,
      )
      .all(from)
      .map((row) => ({
        no: Number(row.no),
        points: Number(row.points),
        name: String(row.name),
        emblem: Number(row.emblem),
        color: Number(row.color),
        reports: Number(row.reports),
      }));
  }
  trophiesOf(id: string): Trophies {
    const trophies: Trophies = { week: [0, 0, 0], year: [0, 0, 0] };
    const rows = this.db
      .prepare(
        `SELECT contest,place,COUNT(*) AS n FROM results
         WHERE id=? AND contest IN ('week','year') AND place<=${BEST_PLACES} GROUP BY contest,place`,
      )
      .all(id);
    for (const { contest, place, n } of rows) trophies[contest as Contest][Number(place) - 1] = Number(n);
    return trophies;
  }

  // ---- years of the colony ----

  addYear(no: number, at: number, figures: YearFigures) {
    this.db.prepare('INSERT OR REPLACE INTO years(no,at,figures) VALUES(?,?,?)').run(no, at, JSON.stringify(figures));
  }
  /** Number of the last year that was written down; 0 when there is none. */
  lastYear(): number {
    return Number(this.db.prepare('SELECT COALESCE(MAX(no),0) AS no FROM years').get()!.no);
  }
  figuresOf(no: number): YearFigures | null {
    const row = this.db.prepare('SELECT figures FROM years WHERE no=?').get(no);
    return row ? JSON.parse(String(row.figures)) : null;
  }
  /** The latest years, the last one first. */
  years(limit: number): { no: number; at: number; figures: YearFigures }[] {
    return this.db
      .prepare('SELECT no,at,figures FROM years ORDER BY no DESC LIMIT ?')
      .all(limit)
      .map(({ no, at, figures }) => ({ no: Number(no), at: Number(at), figures: JSON.parse(String(figures)) }));
  }
  /** The most honey with which a year before this one has ended; 0 when there was none. */
  mostHoney(before: number): number {
    const row = this.db
      .prepare("SELECT COALESCE(MAX(json_extract(figures,'$.honey')),0) AS honey FROM years WHERE no<?")
      .get(before);
    return Number(row!.honey);
  }

  /** The place of a player stays empty. */
  erase(id: string) {
    this.db.prepare(`DELETE FROM results WHERE contest<>'family' AND id=?`).run(id);
  }

  removeOrphans() {
    this.db.exec(
      `DELETE FROM results WHERE contest<>'family' AND id NOT IN (SELECT id FROM players);
       DELETE FROM results WHERE contest='family' AND CAST(id AS INTEGER) NOT IN (SELECT id FROM families);`,
    );
  }
}
