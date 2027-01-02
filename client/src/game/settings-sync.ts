// The settings of a player go with the account: keys, camera, controls, sounds and display are the same on every device.
// The picture and the volume stay with the device. The server keeps only what differs from how the game comes.
import { MAX_SETTINGS_LENGTH } from '../../../shared/people.ts';
import type { Net } from '../net/net.ts';
import { isVisitor } from '../ui/people.ts';
import { clean, load, ownChoices, type Settings, save, takeChoices, watchChanges } from '../ui/store.ts';
import type { Session } from './session.ts';

/** A slider changes many times until it stands. */
const PAUSE_MS = 2000;
const RECORD = 'synced';

/** at: the time of the last settings of the server that this browser has. changed: what it has not heard of yet. */
interface Synced {
  at: number;
  changed: string[];
}

function readRecord(): Synced | null {
  try {
    const { at, changed } = JSON.parse(load(RECORD)) as Partial<Synced>;
    return typeof at === 'number' && Array.isArray(changed) ? { at, changed: changed.map(String) } : null;
  } catch {
    return null;
  }
}
const writeRecord = (record: Synced) => save(RECORD, JSON.stringify(record));

const isSame = (one: object, other: object) => {
  const sorted = (value: object) => JSON.stringify(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
  return sorted(one) === sorted(other);
};

/**
 * What the player gets when the server has other settings than this browser. At the first visit of an account nothing that
 * was set here is lost; later only what was changed here since the last time wins.
 */
export function merge(theirs: Partial<Settings>, own: Partial<Settings>, record: Synced | null): Partial<Settings> {
  if (!record) return { ...own, ...theirs };
  const merged: Record<string, unknown> = { ...theirs };
  for (const name of record.changed) {
    if (name in own) merged[name] = own[name as keyof Settings];
    else delete merged[name];
  }
  return merged as Partial<Settings>;
}

export class SettingsSync {
  private readonly net: Net;
  private readonly session: Session;
  private timer = 0;
  /** What was changed after the last settings were sent. */
  private later = new Set<string>();

  constructor(net: Net, session: Session) {
    this.net = net;
    this.session = session;
    net.listen('welcome', ({ settings }) => this.meet(settings));
    net.listen('settings', ({ at }) => {
      if (!isVisitor()) writeRecord({ at, changed: [...this.later] });
    });
    watchChanges((names) => this.note(names));
  }

  /** The game begins, and the server says what it has. */
  private meet(stored?: { at: number; v: unknown }) {
    if (isVisitor()) return;
    const own = ownChoices();
    const record = readRecord();
    if (!stored) {
      if (Object.keys(own).length) this.send();
      return;
    }
    if (record?.at === stored.at) {
      if (record.changed.length) this.send();
      return;
    }
    const theirs = clean(stored.v);
    const merged = merge(theirs, own, record);
    if (!isSame(merged, own)) takeChoices(merged);
    writeRecord({ at: stored.at, changed: [] });
    if (!isSame(merged, theirs)) this.send();
  }

  private note(names: string[]) {
    if (!names.length || isVisitor()) return;
    const { at, changed } = readRecord() ?? { at: 0, changed: [] };
    // without a record the browser has never met the account: then everything that is set here counts
    if (at) writeRecord({ at, changed: [...new Set([...changed, ...names])] });
    for (const name of names) this.later.add(name);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.send(), PAUSE_MS);
  }

  /** Without a connection the next visit does it. */
  private send() {
    clearTimeout(this.timer);
    const choices = ownChoices();
    const { token } = this.session;
    if (!token || !this.net.open || JSON.stringify(choices).length > MAX_SETTINGS_LENGTH) return;
    this.later.clear();
    this.net.send({ t: 'settings', token, v: choices });
  }
}
