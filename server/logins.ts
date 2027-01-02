// The stored logins: which accounts somebody opens with an account of Google, Apple or Steam, or with an e-mail address.
// The database knows neither names nor addresses, only digests that nobody can trace back without the secret of the server
// (login/seal.ts). One login can open several accounts, those of a household, and one account can have several logins.
import type { DatabaseSync } from 'node:sqlite';
import { LOGIN_WAYS, type LoginNote, type LoginWay } from '../shared/login.ts';

/**
 * logins.token: what ends the connection at the provider, sealed; only Apple has one. farewells: the tokens of logins that
 * do not exist any more, until the provider knows.
 */
export const LOGINS_SCHEMA = `
CREATE TABLE IF NOT EXISTS logins(id INTEGER PRIMARY KEY AUTOINCREMENT,way TEXT,digest TEXT,token TEXT,at INTEGER,UNIQUE(way,digest));
CREATE TABLE IF NOT EXISTS login_accounts(login INTEGER,player TEXT,at INTEGER,PRIMARY KEY(login,player));
CREATE INDEX IF NOT EXISTS laccount ON login_accounts(player);
CREATE TABLE IF NOT EXISTS farewells(id INTEGER PRIMARY KEY AUTOINCREMENT,way TEXT,token TEXT,at INTEGER);`;

const isWay = (way: unknown): way is LoginWay => (LOGIN_WAYS as readonly unknown[]).includes(way);

/** Who has signed in, without saying who it is. */
export interface Proof {
  way: LoginWay;
  digest: string;
  /** see the schema; '' for most ways */
  token: string;
}

export interface Farewell {
  id: number;
  way: LoginWay;
  token: string;
  /** ms since 1970 */
  at: number;
}

export class LoginTable {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  /** The number of a login, or 0 when nobody has used it yet. */
  find({ way, digest }: Proof): number {
    return Number(this.db.prepare('SELECT id FROM logins WHERE way=? AND digest=?').get(way, digest)?.id ?? 0);
  }

  /** The accounts that a login opens, the first ones first. */
  accountsOf(login: number): string[] {
    return this.db
      .prepare('SELECT player FROM login_accounts WHERE login=? ORDER BY rowid')
      .all(login)
      .map(({ player }) => String(player));
  }

  /** The logins of an account, the first ones first. */
  of(account: string): LoginNote[] {
    return this.db
      .prepare(
        'SELECT l.id,l.way,a.at FROM login_accounts a JOIN logins l ON l.id=a.login WHERE a.player=? ORDER BY a.rowid',
      )
      .all(account)
      .flatMap(({ id, way, at }) => (isWay(way) ? [{ id: Number(id), way, at: Number(at) }] : []));
  }

  has(account: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM login_accounts WHERE player=?').get(account);
  }

  /** From now on the login opens these accounts as well. Returns its number. */
  link({ way, digest, token }: Proof, accounts: readonly string[], now = Date.now()): number {
    this.db
      .prepare(
        `INSERT INTO logins(way,digest,token,at) VALUES(?,?,?,?)
         ON CONFLICT(way,digest) DO UPDATE SET token=CASE WHEN excluded.token<>'' THEN excluded.token ELSE token END`,
      )
      .run(way, digest, token, now);
    const login = this.find({ way, digest, token });
    const insert = this.db.prepare('INSERT OR IGNORE INTO login_accounts(login,player,at) VALUES(?,?,?)');
    for (const account of accounts) insert.run(login, account, now);
    return login;
  }

  /** Returns whether the account had this login. */
  unlink(account: string, login: number): boolean {
    const { changes } = this.db.prepare('DELETE FROM login_accounts WHERE player=? AND login=?').run(account, login);
    this.removeUnused();
    return Number(changes) > 0;
  }

  erase(account: string) {
    this.db.prepare('DELETE FROM login_accounts WHERE player=?').run(account);
    this.removeUnused();
  }

  removeOrphans() {
    this.db.exec('DELETE FROM login_accounts WHERE player NOT IN (SELECT id FROM players)');
    this.removeUnused();
  }

  /** A login that opens nothing any more goes, and its provider is told about it later. */
  private removeUnused() {
    const unused = 'id NOT IN (SELECT login FROM login_accounts)';
    this.db
      .prepare(`INSERT INTO farewells(way,token,at) SELECT way,token,? FROM logins WHERE token<>'' AND ${unused}`)
      .run(Date.now());
    this.db.exec(`DELETE FROM logins WHERE ${unused}`);
  }

  // ---- logins that the provider still has to forget ----

  farewells(): Farewell[] {
    return this.db
      .prepare('SELECT * FROM farewells ORDER BY id')
      .all()
      .flatMap(({ id, way, token, at }) =>
        isWay(way) ? [{ id: Number(id), way, token: String(token), at: Number(at) }] : [],
      );
  }
  addFarewell({ way, token }: Proof) {
    this.db.prepare('INSERT INTO farewells(way,token,at) VALUES(?,?,?)').run(way, token, Date.now());
  }
  forgetFarewell(id: number) {
    this.db.prepare('DELETE FROM farewells WHERE id=?').run(id);
  }

  /** How many accounts have a login. */
  countAccounts(): number {
    return Number(this.db.prepare('SELECT COUNT(DISTINCT player) AS n FROM login_accounts').get()!.n);
  }
}
