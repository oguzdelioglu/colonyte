// The stored reports: what is meant, who has reported it, and what has become of it. The rules are in game/reports.ts.
import type { DatabaseSync } from 'node:sqlite';
import type { Channel } from '../shared/chat.ts';
import type { ReportKind, Verdict } from '../shared/reports.ts';
import { REPORT_DAYS } from '../shared/retention.ts';
import { nobody } from './families.ts';

export const REPORTS_SCHEMA = `
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT,subject TEXT,name TEXT,text TEXT,channel TEXT,said INTEGER,reporters TEXT,at INTEGER,closed INTEGER,verdict TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS rabout ON reports(kind,subject,name,said);
CREATE INDEX IF NOT EXISTS rclosed ON reports(closed,at);`;

const DAY_MS = 86400000;

/** What a report is about. */
export interface Reported {
  kind: ReportKind;
  /** the account, or the number of the family */
  subject: string;
  /** of the player or the family, at that moment */
  name: string;
  /** Only for a message: the words, where they were written, and when (ms since 1970). */
  text: string;
  channel: Channel | '';
  said: number;
}
export interface StoredReport extends Reported {
  id: number;
  /** The accounts that have reported it. */
  reporters: string[];
  /** of the first report, ms since 1970 */
  at: number;
  /** ms since 1970; 0: nobody has looked at it yet */
  closed: number;
  verdict: Verdict | '';
}

const readReport = (row: Record<string, unknown>): StoredReport => ({
  id: Number(row.id),
  kind: String(row.kind) as ReportKind,
  subject: String(row.subject),
  name: String(row.name),
  text: String(row.text),
  channel: String(row.channel) as Channel | '',
  said: Number(row.said),
  reporters: JSON.parse(String(row.reporters)),
  at: Number(row.at),
  closed: Number(row.closed),
  verdict: String(row.verdict) as Verdict | '',
});

export class ReportTable {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  get(id: number): StoredReport | null {
    const row = this.db.prepare('SELECT * FROM reports WHERE id=?').get(id);
    return row ? readReport(row) : null;
  }
  find({ kind, subject, name, said }: Reported): StoredReport | null {
    const row = this.db
      .prepare('SELECT * FROM reports WHERE kind=? AND subject=? AND name=? AND said=?')
      .get(kind, subject, name, said);
    return row ? readReport(row) : null;
  }

  /** One more player has reported it. What was settled before begins anew. */
  note({ kind, subject, name, text, channel, said }: Reported, reporter: string, now = Date.now()) {
    this.db
      .prepare(
        `INSERT INTO reports(kind,subject,name,text,channel,said,reporters,at,closed,verdict)
         VALUES(:kind,:subject,:name,:text,:channel,:said,json_array(:reporter),:now,0,'')
         ON CONFLICT(kind,subject,name,said) DO UPDATE SET at=CASE WHEN closed THEN excluded.at ELSE at END,
         reporters=CASE WHEN closed THEN excluded.reporters ELSE json_insert(reporters,'$[#]',:reporter) END,
         closed=0,verdict=''`,
      )
      .run({ kind, subject, name, text, channel, said, reporter, now });
  }

  /** Those that wait, the oldest first. */
  waiting(limit: number): StoredReport[] {
    return this.db.prepare('SELECT * FROM reports WHERE closed=0 ORDER BY at,id LIMIT ?').all(limit).map(readReport);
  }
  countWaiting(): number {
    return Number(this.db.prepare('SELECT COUNT(*) AS n FROM reports WHERE closed=0').get()!.n);
  }
  waitingAbout(kind: ReportKind, subject: string): StoredReport[] {
    return this.db
      .prepare('SELECT * FROM reports WHERE closed=0 AND kind=? AND subject=?')
      .all(kind, subject)
      .map(readReport);
  }
  /** Those that are settled, the latest first. */
  settled(limit: number): StoredReport[] {
    return this.db
      .prepare('SELECT * FROM reports WHERE closed>0 ORDER BY closed DESC,id DESC LIMIT ?')
      .all(limit)
      .map(readReport);
  }
  close(id: number, verdict: Verdict, now = Date.now()) {
    this.db.prepare('UPDATE reports SET closed=?,verdict=? WHERE id=?').run(now, verdict, id);
  }

  /** What was reported about the player goes. What the player has reported stays, but nobody knows any more by whom. */
  erase(account: string) {
    this.db.prepare(`DELETE FROM reports WHERE kind<>'family' AND subject=?`).run(account);
    this.db
      .prepare(
        `UPDATE reports SET reporters=(SELECT json_group_array(CASE value WHEN :account THEN :nobody ELSE value END)
         FROM json_each(reporters)) WHERE instr(reporters,:account)>0`,
      )
      .run({ account, nobody: nobody() });
  }
  removeOld(now = Date.now()) {
    this.db.prepare('DELETE FROM reports WHERE closed>0 AND closed<?').run(now - REPORT_DAYS * DAY_MS);
  }
  removeOrphans(now = Date.now()) {
    this.db.exec(`DELETE FROM reports WHERE kind<>'family' AND subject NOT IN (SELECT id FROM players)`);
    this.db
      .prepare(
        `UPDATE reports SET closed=?,verdict='gone' WHERE closed=0 AND kind='family'
         AND CAST(subject AS INTEGER) NOT IN (SELECT id FROM families)`,
      )
      .run(now);
  }
}
