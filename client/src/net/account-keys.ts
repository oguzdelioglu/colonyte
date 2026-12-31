// The key that opens the account of a player. It lies in the storage of the browser, and once more in a cookie that only the
// server can read, because some browsers empty their storage. A code in the address brings in somebody from another device.
const PATH = '/api/keys';
/** The start page does not wait for longer. */
const PATIENCE_MS = 3000;
const CODE_MARK = '#code=';
const CODE = new RegExp(`^${CODE_MARK}([\\w-]+)$`);

let backedUp = '';

async function exchange(keys: string[]): Promise<string[]> {
  const response = await fetch(PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ keys }),
    signal: AbortSignal.timeout(PATIENCE_MS),
  });
  if (!response.ok) throw new Error(String(response.status));
  return ((await response.json()) as { keys: string[] }).keys;
}

/** Renews the cookie, once for every page and key. */
export async function backUpKey(key: string) {
  if (key === backedUp) return;
  backedUp = key;
  try {
    await exchange([key]);
  } catch {
    // The storage still has it, and the next visit tries again.
  }
}

/** The key of whoever was the last to play here, when the storage has none. '' when nobody was. */
export async function restoreKey(): Promise<string> {
  try {
    const [key = ''] = await exchange([]);
    backedUp = key;
    return key;
  } catch {
    return '';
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
