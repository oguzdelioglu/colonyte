// The album of the lineages: the card of every finished life. The latest and the best ones of each account stay.
import type { DatabaseSync } from 'node:sqlite';
import { ALBUM, type AlbumEntry } from '../shared/lineage.ts';

export const ALBUM_SCHEMA =
  'CREATE TABLE IF NOT EXISTS lives(id INTEGER PRIMARY KEY AUTOINCREMENT,player TEXT,kind INTEGER,ended INTEGER,points INTEGER,age REAL,cause TEXT,card TEXT);CREATE INDEX IF NOT EXISTS lplayer ON lives(player,id);';

/** What the album needs to know about the card of a life. */
export interface LifeCard {
  kind: number;
  /** seconds since 1970 */
  date: number;
  pts: number;
  age: number;
  cause: string;
}

export class Album {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  add(player: string, card: LifeCard) {
    this.db
      .prepare('INSERT INTO lives(player,kind,ended,points,age,cause,card) VALUES(?,?,?,?,?,?,?)')
      .run(player, card.kind, card.date, card.pts, card.age, card.cause, JSON.stringify(card));
    this.db
      .prepare(
        `DELETE FROM lives WHERE player=:player
         AND id NOT IN (SELECT id FROM lives WHERE player=:player ORDER BY id DESC LIMIT ${ALBUM.latest})
         AND id NOT IN (SELECT id FROM lives WHERE player=:player ORDER BY points DESC,id DESC LIMIT ${ALBUM.best})`,
      )
      .run({ player });
  }

  /** The lives of an account, the latest first. */
  of(player: string): AlbumEntry[] {
    return this.db
      .prepare('SELECT id,kind,ended,points,age,cause FROM lives WHERE player=? ORDER BY id DESC')
      .all(player)
      .map((row) => ({
        id: Number(row.id),
        kind: Number(row.kind),
        ended: Number(row.ended),
        points: Number(row.points),
        age: Number(row.age),
        cause: String(row.cause),
      }));
  }
  /** The card of a life, null when the account has no such life. */
  card(player: string, id: number): unknown {
    const row = this.db.prepare('SELECT card FROM lives WHERE id=? AND player=?').get(id, player);
    return row ? JSON.parse(String(row.card)) : null;
  }

  erase(player: string) {
    this.db.prepare('DELETE FROM lives WHERE player=?').run(player);
  }
  /** Takes the name of a player off the cards of the others. `key`: see keyOf() in game/friends.ts. */
  forgetKiller(key: string) {
    this.db
      .prepare(`UPDATE lives SET card=json_set(card,'$.by','','$.key','') WHERE instr(card,?)>0`)
      .run(JSON.stringify(key));
  }

  removeOrphans() {
    this.db.exec('DELETE FROM lives WHERE player NOT IN (SELECT id FROM players)');
  }
}
