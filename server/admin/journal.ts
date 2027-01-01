// What has happened lately, for the admin page: who came, joined, died and left. Only in memory, and not for long.
import type { JournalEntry, JournalKind } from '../../shared/admin.ts';
import { JOURNAL_HOURS } from '../../shared/retention.ts';
import type { Client } from '../client.ts';

const MAX_ENTRIES = 300;
const MAX_AGE_MS = JOURNAL_HOURS * 3600_000;

export class Journal {
  onEntry: (entry: JournalEntry) => void = () => {};
  private entries: JournalEntry[] = [];
  private count = 0;

  add(what: JournalKind, client: Client | null, note = '', name = client?.entity?.name ?? '') {
    const entry: JournalEntry = {
      n: ++this.count,
      at: Date.now(),
      what,
      name,
      kind: client?.entity?.kind ?? -1,
      country: client?.origin.country ?? '',
      device: client?.origin.device ?? '',
      ip: client?.address ?? '',
      key: client?.account?.id ?? '',
      note,
      source: client?.origin.source ?? '',
    };
    this.entries.push(entry);
    if (this.entries.length > MAX_ENTRIES) this.entries.shift();
    this.onEntry(entry);
  }

  /** It has turned out that the player is a child, or too young for the chat. */
  forgetAddresses(account: string) {
    for (const entry of this.entries) if (entry.key === account) entry.ip = '';
  }
  /** The account of a player is deleted. */
  erase(account: string) {
    this.entries = this.entries.filter(({ key }) => key !== account);
  }

  /** Oldest first. */
  list(): JournalEntry[] {
    return this.entries;
  }
  /** From time to time: forgets what is too old. */
  tidy() {
    const oldest = Date.now() - MAX_AGE_MS;
    this.entries = this.entries.filter(({ at }) => at > oldest);
  }
}
