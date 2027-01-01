// A second place for the keys of a browser: a cookie that no script can read. Some browsers empty the storage of a page
// that was not opened for a week. The cookie stays, and with it the way back into the accounts of everyone who plays there.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { KEYS_COOKIE, MAX_PEOPLE } from '../shared/people.ts';
import { COOKIE_DAYS } from '../shared/retention.ts';
import type { Keys } from './keys.ts';
import type { Store } from './persist.ts';
import { isSecure, readObject } from './request.ts';

export const KEYS_PATH = '/api/keys';
/** In seconds. Every visit starts the time anew. */
const MAX_AGE = COOKIE_DAYS * 86400;
const MAX_BODY_BYTES = 1024;
/** The letters of a key, and what separates two of them. */
const KEY = /^[\w-]{20,80}$/;
const SEPARATOR = '.';

function keysInCookie({ headers }: IncomingMessage): string[] {
  const cookie = (headers.cookie ?? '').split(';').find((part) => part.trim().startsWith(`${KEYS_COOKIE}=`));
  return cookie?.split('=')[1]?.trim().split(SEPARATOR) ?? [];
}

/** The keys that open an account, by account, the first ones first. */
function selectKeys(keys: Keys, candidates: readonly unknown[]): Map<string, string> {
  const byAccount = new Map<string, string>();
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !KEY.test(candidate)) continue;
    const account = keys.accountOf(candidate);
    if (account && !byAccount.has(account)) byAccount.set(account, candidate);
    if (byAccount.size === MAX_PEOPLE) break;
  }
  return byAccount;
}

/**
 * The page sends the keys it has, or none when its storage is empty, and those of people who were taken off its list. The
 * answer lists everyone whose key is still good.
 */
export async function answerKeys(store: Store, request: IncomingMessage, response: ServerResponse) {
  response.setHeader('cache-control', 'no-store');
  const body = request.method === 'POST' ? await readObject(request, MAX_BODY_BYTES) : null;
  if (!body) {
    response.statusCode = 400;
    response.end();
    return;
  }
  const given = listIn(body.keys);
  const gone = new Set(listIn(body.gone));
  const remembered = keysInCookie(request).filter((key) => !gone.has(key));
  const kept = selectKeys(store.keys, [...given, ...remembered.slice(0, MAX_PEOPLE)]);
  const attributes = `Path=${KEYS_PATH}; Max-Age=${kept.size ? MAX_AGE : 0}; HttpOnly; SameSite=Strict`;
  const cookie = `${KEYS_COOKIE}=${[...kept.values()].join(SEPARATOR)}`;
  response.setHeader('set-cookie', `${cookie}; ${attributes}${isSecure(request) ? '; Secure' : ''}`);
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify({ people: [...kept.values()].map((key) => store.holderOf(key)) }));
}

const listIn = (value: unknown): unknown[] => (Array.isArray(value) ? value.slice(0, MAX_PEOPLE) : []);
