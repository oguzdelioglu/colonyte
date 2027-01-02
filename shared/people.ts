// The people who play in one browser: a family at one computer, for example. Each has an own account.

/** More people than this are not remembered. */
export const MAX_PEOPLE = 8;
/** The cookie with their keys, see server/key-cookie.ts. The privacy policy names it. */
export const KEYS_COOKIE = 'colonyte_keys';

/** The settings of a player that go with the account, as JSON. A message has room for no more. */
export const MAX_SETTINGS_LENGTH = 1700;

/** The form of a key that opens an account. */
export const ACCOUNT_KEY = /^[\w-]{20,80}$/;

/** Somebody who has played in this browser, as the server knows it from the key. */
export interface KeyHolder {
  key: string;
  name: string;
  /** the profile of a child, see server/game/children.ts */
  child?: 1;
}

/** What /api/erase says: whose account it is, with the number of the life and the level of the lineage, or that it is gone. */
export type EraseAnswer = { name: string; lives: number; level: number } | { done: 1 };
