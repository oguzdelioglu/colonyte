// Permanent storage: players under an anonymous key and the colony in a single row. One file, through node:sqlite.

import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SavedLife } from './entity.ts';

/** Without the characters that are easily mistaken for one another (0 and O, 1, I and L). */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
const TOKEN_BYTES = 24;
const INVITE_LENGTH = 6;
const RECOVERY_CODE_LENGTH = 10;
const DAY_MS = 86400000;
const BACKUP_FILE = /^colonyte-\d{17}\.db$/;

const SCHEMA =
  'PRAGMA journal_mode=WAL;PRAGMA synchronous=NORMAL;CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY,code TEXT,updated INTEGER,data TEXT);CREATE INDEX IF NOT EXISTS pcode ON players(code);CREATE TABLE IF NOT EXISTS world(k TEXT PRIMARY KEY,v TEXT);';

/** What is remembered about a player. Stored as JSON: the names of the fields must not change. */
export interface Profile {
  name: string;
  bee: SavedLife | null;
  hornet: SavedLife | null;
  meta: ProfileMeta;
}

interface ProfileMeta {
  /** number of finished lives */
  lives: number;
  /** the greatest age reached, in bee days */
  best: number;
  /** mastery that passes on to the next life */
  heir: Record<string, number> | null;
  trait: string;
  /** finished lessons, as bits: 1 those of the bee, 2 those of the hornet */
  taught?: number;
  /** last visit, in seconds since 1970 */
  seen: number;
  /** code of the link that invites friends */
  inv: string;
  /** card of a life that ended while the player was away */
  card: unknown;
  /** where the player was when the server restarted */
  at?: { t: number; kind: number; body: Record<string, number> } | null;
}

const hashOf = (secret: string) => createHash('sha256').update(secret).digest('hex');

function randomCode(length: number): string {
  let code = '';
  for (const byte of randomBytes(length)) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return code;
}

export class Store {
  private db: DatabaseSync;
  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(SCHEMA);
  }

  /** A new key for a player. The database holds only its hash, never the key itself. */
  token() {
    return randomBytes(TOKEN_BYTES).toString('base64url');
  }
  invite() {
    return randomCode(INVITE_LENGTH);
  }

  get(token: string): Profile | null {
    const row = this.db.prepare('SELECT data FROM players WHERE id=?').get(hashOf(token)) as
      | { data: string }
      | undefined;
    return row ? JSON.parse(row.data) : null;
  }
  put(token: string, profile: Profile) {
    this.db
      .prepare(
        'INSERT INTO players(id,updated,data) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,data=excluded.data',
      )
      .run(hashOf(token), Date.now(), JSON.stringify(profile));
  }

  /** A code that moves the player to another device. It works once. */
  code(token: string): string {
    const code = randomCode(RECOVERY_CODE_LENGTH);
    this.db.prepare('UPDATE players SET code=? WHERE id=?').run(hashOf(code), hashOf(token));
    return `${code.slice(0, 5)}-${code.slice(5)}`;
  }
  /** Exchanges a code for a new key. The old key stops working. */
  recover(typedCode: string): string | null {
    const code = typedCode.toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (code.length !== RECOVERY_CODE_LENGTH) return null;
    const player = this.db.prepare('SELECT id FROM players WHERE code=?').get(hashOf(code)) as
      | { id: string }
      | undefined;
    if (!player) return null;
    const token = this.token();
    this.db.prepare('UPDATE players SET id=?,code=NULL WHERE id=?').run(hashOf(token), player.id);
    return token;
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

  /** Deletes players who have not come back for a long time, so that personal data does not pile up. */
  prune(days = 180) {
    this.db.prepare('DELETE FROM players WHERE updated<?').run(Date.now() - days * DAY_MS);
  }
  /** Makes a consistent copy while running. The newest `keep` copies stay; other files in the directory are not touched. */
  backup(directory: string, keep = 28): string {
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
