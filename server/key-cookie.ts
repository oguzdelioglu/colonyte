// A second place for the keys of a browser: a cookie that no script can read. Some browsers empty the storage of a page
// that was not opened for a week. The cookie stays, and with it the way back into the account.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Keys } from './keys.ts';
import { isSecure, readObject } from './request.ts';

export const KEYS_PATH = '/api/keys';
const COOKIE = 'colonyte_keys';
/** Several people may play in one browser. */
const MAX_KEYS = 8;
/** Browsers do not keep a cookie for longer than this, in seconds. Every visit starts the time anew. */
const MAX_AGE = 400 * 86400;
const MAX_BODY_BYTES = 1024;
/** The letters of a key, and what separates two of them. */
const KEY = /^[\w-]{20,80}$/;
const SEPARATOR = '.';

function keysInCookie({ headers }: IncomingMessage): string[] {
  const cookie = (headers.cookie ?? '').split(';').find((part) => part.trim().startsWith(`${COOKIE}=`));
  return cookie?.split('=')[1]?.trim().split(SEPARATOR) ?? [];
}

/** The keys that open an account, one for each account, the first ones first. */
function selectKeys(keys: Keys, candidates: readonly unknown[]): string[] {
  const byAccount = new Map<string, string>();
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !KEY.test(candidate)) continue;
    const account = keys.accountOf(candidate);
    if (account && !byAccount.has(account)) byAccount.set(account, candidate);
    if (byAccount.size === MAX_KEYS) break;
  }
  return [...byAccount.values()];
}

/** The page sends the keys it has, or none when its storage is empty. The answer lists all keys that are still good. */
export async function answerKeys(keys: Keys, request: IncomingMessage, response: ServerResponse) {
  response.setHeader('cache-control', 'no-store');
  const body = request.method === 'POST' ? await readObject(request, MAX_BODY_BYTES) : null;
  if (!body) {
    response.statusCode = 400;
    response.end();
    return;
  }
  const given = Array.isArray(body.keys) ? body.keys.slice(0, MAX_KEYS) : [];
  const kept = selectKeys(keys, [...given, ...keysInCookie(request).slice(0, MAX_KEYS)]);
  const attributes = `Path=${KEYS_PATH}; Max-Age=${kept.length ? MAX_AGE : 0}; HttpOnly; SameSite=Strict`;
  response.setHeader(
    'set-cookie',
    `${COOKIE}=${kept.join(SEPARATOR)}; ${attributes}${isSecure(request) ? '; Secure' : ''}`,
  );
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify({ keys: kept }));
}
