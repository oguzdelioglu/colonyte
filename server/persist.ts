// Kalıcı kayıt: anonim anahtarla oyuncular, tek satırda koloni. node:sqlite, tek dosya.

import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const ALPHA = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export interface Profile {
  name: string;
  bee: any;
  hornet: any;
  meta: {
    lives: number;
    best: number /** yeni ömre aktarılan ustalık */;
    heir: Record<string, number> | null;
    trait: string /** bitirilen dersler: 1 arı, 2 eşek arısı */;
    taught?: number;
    seen: number /** arkadaş linki kodu */;
    inv: string /** çevrimdışıyken biten ömrün kartı */;
    card: unknown /** sunucu yenilenirken bulunduğu yer */;
    at?: { t: number; kind: number; body: Record<string, number> } | null;
  };
}
export class Store {
  private db: DatabaseSync;
  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(
      'PRAGMA journal_mode=WAL;PRAGMA synchronous=NORMAL;CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY,code TEXT,updated INTEGER,data TEXT);CREATE INDEX IF NOT EXISTS pcode ON players(code);CREATE TABLE IF NOT EXISTS world(k TEXT PRIMARY KEY,v TEXT);',
    );
  }
  /** Anahtarın kendisi saklanmaz, yalnız özeti. */
  token() {
    return randomBytes(24).toString('base64url');
  }
  invite() {
    let c = '';
    for (const b of randomBytes(6)) c += ALPHA[b % ALPHA.length];
    return c;
  }
  get(token: string): Profile | null {
    const r = this.db.prepare('SELECT data FROM players WHERE id=?').get(sha(token)) as { data: string } | undefined;
    return r ? JSON.parse(r.data) : null;
  }
  put(token: string, p: Profile) {
    this.db
      .prepare(
        'INSERT INTO players(id,updated,data) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,data=excluded.data',
      )
      .run(sha(token), Date.now(), JSON.stringify(p));
  }
  /** Başka cihaza geçiş kodu: 10 karakter, tek kullanımlık. */
  code(token: string): string {
    let c = '';
    for (const b of randomBytes(10)) c += ALPHA[b % ALPHA.length];
    this.db.prepare('UPDATE players SET code=? WHERE id=?').run(sha(c), sha(token));
    return `${c.slice(0, 5)}-${c.slice(5)}`;
  }
  /** Koddan yeni anahtar: eski anahtar geçersizleşir. */
  recover(code: string): string | null {
    const k = code.toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (k.length !== 10) return null;
    const r = this.db.prepare('SELECT id FROM players WHERE code=?').get(sha(k)) as { id: string } | undefined;
    if (!r) return null;
    const t = this.token();
    this.db.prepare('UPDATE players SET id=?,code=NULL WHERE id=?').run(sha(t), r.id);
    return t;
  }
  world(k: string): any {
    const r = this.db.prepare('SELECT v FROM world WHERE k=?').get(k) as { v: string } | undefined;
    return r ? JSON.parse(r.v) : null;
  }
  setWorld(k: string, v: unknown) {
    this.db
      .prepare('INSERT INTO world(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v')
      .run(k, JSON.stringify(v));
  }
  /** Uzun süre girmeyenleri siler (kişisel veri birikmesin). */
  prune(days = 180) {
    this.db.prepare('DELETE FROM players WHERE updated<?').run(Date.now() - days * 86400000);
  }
  /** Çalışırken tutarlı kopya alır; en yeni `keep` kopya kalır, klasördeki başka dosyalara dokunulmaz. */
  backup(dir: string, keep = 28): string {
    mkdirSync(dir, { recursive: true });
    const f = join(dir, `colonyte-${new Date().toISOString().replace(/\D/g, '').slice(0, 17)}.db`);
    this.db.prepare('VACUUM INTO ?').run(f);
    for (const old of readdirSync(dir)
      .filter((q) => /^colonyte-\d{17}\.db$/.test(q))
      .sort()
      .slice(0, -keep))
      rmSync(join(dir, old));
    return f;
  }
  close() {
    this.db.close();
  }
}
