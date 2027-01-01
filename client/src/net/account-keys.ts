// The keys that open the accounts of everyone who plays in this browser. They lie in its storage, and once more in a cookie
// that only the server can read, because some browsers empty their storage. A code in the address brings in somebody from
// another device.
import type { KeyHolder } from '../../../shared/people.ts';

const PATH = '/api/keys';
/** The start page does not wait for longer. */
const PATIENCE_MS = 3000;
const CODE_MARK = '#code=';
const CODE = new RegExp(`^${CODE_MARK}([\\w-]+)$`);

let backedUp = '';

/** gone: keys of people who do not play in this browser any more. */
async function exchange(keys: string[], gone: string[] = []): Promise<KeyHolder[]> {
  const response = await fetch(PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ keys, gone }),
    signal: AbortSignal.timeout(PATIENCE_MS),
  });
  if (!response.ok) throw new Error(String(response.status));
  return ((await response.json()) as { people: KeyHolder[] }).people;
}

/** Renews the cookie, once for every page and list of keys. */
export async function backUpKeys(keys: string[]) {
  const list = keys.join();
  if (!list || list === backedUp) return;
  backedUp = list;
  try {
    await exchange(keys);
  } catch {
    // The storage still has them, and the next visit tries again.
  }
}

/** Takes the key of somebody out of the cookie who was taken off the list. */
export async function forgetKey(key: string, others: string[]) {
  backedUp = others.join();
  try {
    await exchange(others, [key]);
  } catch {
    // The cookie keeps a key that this page does not show any more.
  }
}

/** Everybody who has played here, when the storage knows nobody. */
export async function restoreKeys(): Promise<KeyHolder[]> {
  try {
    return await exchange([]);
  } catch {
    return [];
  }
}

/** The address that opens this account on another device. */
export const addressWithCode = (origin: string, code: string) => `${origin}/${CODE_MARK}${code.replace('-', '')}`;

/** Takes a code out of the address, so that neither the history nor anybody who counts visits learns of it. */
export function takeCodeFromAddress(): string {
  const code = CODE.exec(location.hash)?.[1] ?? '';
  if (code) history.replaceState(history.state, '', location.pathname + location.search);
  return code;
}
