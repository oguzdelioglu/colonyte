// Remembers for a month which accounts were deleted, in a small file beside the database. A backup that is brought back
// still has them: then they are deleted once more when the server starts. An id says nothing about its player.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { ERASED_DAYS } from '../shared/retention.ts';

const KEPT_MS = ERASED_DAYS * 86400_000;

interface Entry {
  /** ms since 1970 */
  at: number;
  id: string;
}

export class ErasedAccounts {
  private readonly file: string;

  /** '': nothing is written, for a database that lives only in memory. */
  constructor(file: string) {
    this.file = file;
  }

  add(id: string, now = Date.now()) {
    if (!this.file) return;
    const entries = [...this.read(now), { at: now, id }];
    writeFileSync(this.file, entries.map((entry) => `${entry.at} ${entry.id}\n`).join(''));
  }

  ids(now = Date.now()): string[] {
    return this.read(now).map(({ id }) => id);
  }

  private read(now: number): Entry[] {
    if (!this.file || !existsSync(this.file)) return [];
    return readFileSync(this.file, 'utf8')
      .split('\n')
      .map((line) => line.split(' '))
      .map(([at, id]) => ({ at: Number(at), id: id ?? '' }))
      .filter(({ at, id }) => id && now - at < KEPT_MS);
  }
}
