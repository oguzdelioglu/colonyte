// The keys that open the accounts of everyone who plays in this browser. They lie in its storage and once more in a second
// place, because some browsers empty their storage: in a cookie that only the server can read, and in an app wherever the
// app keeps them. A code in the address brings in somebody from another device.
import { ACCOUNT_KEY, type KeyHolder, MAX_PEOPLE } from '../../../shared/people.ts';
import { type Shell, shell } from '../platform/shell.ts';

const PATH = '/api/keys';
/** The start page does not wait for longer. */
const PATIENCE_MS = 3000;
const CODE_MARK = '#code=';
const CODE = new RegExp(`^${CODE_MARK}([\\w-]+)$`);

interface SecondPlace {
  /** gone: the key of somebody who does not play here any more. */
  keep(people: readonly KeyHolder[], gone?: string): Promise<void>;
  recall(): Promise<KeyHolder[]>;
}

// ---- in a browser ----

async function exchange(people: readonly KeyHolder[], gone: string[] = []): Promise<KeyHolder[]> {
  const response = await fetch(PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ keys: people.map(({ key }) => key), gone }),
    signal: AbortSignal.timeout(PATIENCE_MS),
  });
  if (!response.ok) throw new Error(String(response.status));
  return ((await response.json()) as { people: KeyHolder[] }).people;
}

const cookie: SecondPlace = {
  async keep(people, gone) {
    await exchange(people, gone ? [gone] : []);
  },
  recall: () => exchange([]),
};

// ---- in an app ----

/** What the app has kept may come from another version of it, or from another device of the player. */
function readHolder(value: unknown): KeyHolder[] {
  const { key, name, child } = (value ?? {}) as Partial<Record<keyof KeyHolder, unknown>>;
  if (typeof key !== 'string' || !ACCOUNT_KEY.test(key)) return [];
  return [{ key, name: typeof name === 'string' ? name : '', ...(child ? { child: 1 } : {}) }];
}

function readHolders(text: string): KeyHolder[] {
  try {
    const list: unknown = JSON.parse(text);
    return Array.isArray(list) ? list.flatMap(readHolder).slice(0, MAX_PEOPLE) : [];
  } catch {
    return [];
  }
}

const placeOf = (app: Shell): SecondPlace => ({
  async keep(people) {
    app.keep?.(JSON.stringify(people));
  },
  async recall() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const silence = new Promise<null>((resolve) => {
      timer = setTimeout(resolve, PATIENCE_MS, null);
    });
    try {
      return readHolders((await Promise.race([app.recall?.(), silence])) ?? '');
    } finally {
      clearTimeout(timer);
    }
  },
});

// ---- both ----

const secondPlace = shell ? placeOf(shell) : cookie;
let backedUp = '';

/** Keeps the keys of everybody in the second place, once for every page and list of people. */
export async function backUpKeys(people: readonly KeyHolder[]) {
  const list = JSON.stringify(people);
  if (!people.length || list === backedUp) return;
  backedUp = list;
  try {
    await secondPlace.keep(people);
  } catch {
    // The storage still has them, and the next visit tries again.
  }
}

/** Takes the key of somebody out of the second place who was taken off the list. */
export async function forgetKey(key: string, others: readonly KeyHolder[]) {
  backedUp = JSON.stringify(others);
  try {
    await secondPlace.keep(others, key);
  } catch {
    // It keeps a key that this page does not show any more.
  }
}

/** Everybody who has played here, when the storage knows nobody. */
export async function restoreKeys(): Promise<KeyHolder[]> {
  try {
    return await secondPlace.recall();
  } catch {
    return [];
  }
}

// ---- codes ----

/** The address that opens this account on another device. */
export const addressWithCode = (origin: string, code: string) => `${origin}/${CODE_MARK}${code.replace('-', '')}`;

/** Takes a code out of the address, so that neither the history nor anybody who counts visits learns of it. */
export function takeCodeFromAddress(): string {
  const code = CODE.exec(location.hash)?.[1] ?? '';
  if (code) history.replaceState(history.state, '', location.pathname + location.search);
  return code;
}
