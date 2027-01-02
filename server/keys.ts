// The keys that open the accounts of the players. There are no passwords: every browser in which an account is opened has
// a key of its own, and a code lets another browser in. The database holds only the hashes of keys and codes.
import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

/** codes.until: ms since 1970, or 0 for a code that stays. */
export const KEYS_SCHEMA =
  'CREATE TABLE IF NOT EXISTS keys(hash TEXT PRIMARY KEY,player TEXT,at INTEGER);CREATE INDEX IF NOT EXISTS kplayer ON keys(player);CREATE TABLE IF NOT EXISTS codes(hash TEXT PRIMARY KEY,player TEXT,until INTEGER);CREATE INDEX IF NOT EXISTS cplayer ON codes(player);';

/** Without the characters that are easily mistaken for one another (0 and O, 1, I and L). */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const KEY_BYTES = 24;
/** An account does not collect keys for ever: beyond this number the one that was not used for longest goes. */
const MAX_KEYS = 20;

/** The code for a device that is at hand, and the one to write down for the day on which all devices are lost. */
const TRANSFER_LENGTH = 8;
const BACKUP_LENGTH = 10;
/** How long the first one works. */
export const TRANSFER_SECONDS = 600;

export const hashOf = (secret: string) => createHash('sha256').update(secret).digest('hex');

/** A key as a page has sent it, or ''. */
export const readToken = (token: unknown) =>
  typeof token === 'string' && token.length > 20 && token.length < 80 ? token : '';

const createKey = () => randomBytes(KEY_BYTES).toString('base64url');

export function randomCode(length: number): string {
  let code = '';
  for (const byte of randomBytes(length)) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return code;
}

export class Keys {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    // accounts from the time when each had a single key: its hash was the id
    db.exec(
      `INSERT OR IGNORE INTO keys(hash,player,at) SELECT id,id,updated FROM players
       WHERE id NOT IN (SELECT player FROM keys);
       INSERT OR IGNORE INTO codes(hash,player,until) SELECT code,id,0 FROM players WHERE code IS NOT NULL;
       UPDATE players SET code=NULL WHERE code IS NOT NULL;`,
    );
  }

  // ---- keys ----

  /** A new account and its first key. */
  create(): { id: string; token: string } {
    const token = createKey();
    const id = hashOf(token);
    this.add(id, token);
    return { id, token };
  }

  /** The id of the account that a key opens, or ''. */
  accountOf(token: string): string {
    if (!token) return '';
    const row = this.db.prepare('SELECT player FROM keys WHERE hash=?').get(hashOf(token));
    return row ? String(row.player) : '';
  }

  /** The player has come with this key. */
  noteUse(token: string, now = Date.now()) {
    this.db.prepare('UPDATE keys SET at=? WHERE hash=?').run(now, hashOf(token));
  }

  /** How many browsers can open the account. */
  countOf(id: string): number {
    return Number(this.db.prepare('SELECT COUNT(*) AS n FROM keys WHERE player=?').get(id)!.n);
  }

  /** From now on only this key opens the account. The codes end as well. */
  dropOthers(id: string, token: string) {
    this.db.prepare('DELETE FROM keys WHERE player=? AND hash<>?').run(id, hashOf(token));
    this.db.prepare('DELETE FROM codes WHERE player=?').run(id);
  }

  /** One more key for an account that exists. */
  addKey(id: string, now = Date.now()): string {
    const token = createKey();
    this.add(id, token, now);
    return token;
  }

  private add(id: string, token: string, now = Date.now()) {
    this.db.prepare('INSERT INTO keys(hash,player,at) VALUES(?,?,?)').run(hashOf(token), id, now);
    this.db
      .prepare(
        `DELETE FROM keys WHERE player=:id AND hash NOT IN
         (SELECT hash FROM keys WHERE player=:id ORDER BY at DESC,rowid DESC LIMIT ${MAX_KEYS})`,
      )
      .run({ id });
  }

  // ---- codes ----

  /** A code for another device. It works once and only for some minutes. */
  transferCode(id: string, now = Date.now()): string {
    return this.addCode(id, TRANSFER_LENGTH, now + TRANSFER_SECONDS * 1000);
  }

  /** A code to write down. It works until there is a new one. */
  backupCode(id: string): string {
    return this.addCode(id, BACKUP_LENGTH, 0);
  }

  /** There is at most one code of each kind. */
  private addCode(id: string, length: number, until: number): string {
    const code = randomCode(length);
    this.db.prepare('DELETE FROM codes WHERE player=? AND (until=0)=?').run(id, until ? 0 : 1);
    this.db.prepare('INSERT INTO codes(hash,player,until) VALUES(?,?,?)').run(hashOf(code), id, until);
    return `${code.slice(0, length / 2)}-${code.slice(length / 2)}`;
  }

  hasBackupCode(id: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM codes WHERE player=? AND until=0').get(id);
  }

  /**
   * Exchanges a code for one more key of its account, or for the one of the known keys that opens it already. Null when
   * the code is wrong or over.
   */
  redeem(typedCode: string, now = Date.now(), known: readonly string[] = []): string | null {
    const found = this.findCode(typedCode, now);
    if (!found) return null;
    const { hash, id, isLasting } = found;
    if (!isLasting) this.db.prepare('DELETE FROM codes WHERE hash=?').run(hash);
    const own = known.find((token) => this.accountOf(token) === id);
    return own ?? this.addKey(id, now);
  }

  private findCode(typedCode: string, now: number): { hash: string; id: string; isLasting: boolean } | null {
    const code = typedCode.toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (code.length !== TRANSFER_LENGTH && code.length !== BACKUP_LENGTH) return null;
    const hash = hashOf(code);
    const found = this.db
      .prepare('SELECT player,until FROM codes WHERE hash=? AND (until=0 OR until>?)')
      .get(hash, now);
    return found ? { hash, id: String(found.player), isLasting: !found.until } : null;
  }

  /** The id of the account that a code would open, or ''. The code stays good. */
  accountOfCode(typedCode: string, now = Date.now()): string {
    return this.findCode(typedCode, now)?.id ?? '';
  }

  // ---- order ----

  /** Everything that opens this account. */
  erase(id: string) {
    for (const table of ['keys', 'codes']) this.db.prepare(`DELETE FROM ${table} WHERE player=?`).run(id);
  }

  removeOldCodes(now = Date.now()) {
    this.db.prepare('DELETE FROM codes WHERE until>0 AND until<=?').run(now);
  }

  /** Deletes what belongs to accounts that do not exist any more. */
  removeOrphans() {
    this.db.exec(
      `DELETE FROM keys WHERE player NOT IN (SELECT id FROM players);
       DELETE FROM codes WHERE player NOT IN (SELECT id FROM players);`,
    );
  }
}
