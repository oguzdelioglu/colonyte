// The people who play in one browser: a family at one computer, for example. Each has an own account.

/** More people than this are not remembered. */
export const MAX_PEOPLE = 8;

/** Somebody who has played in this browser, as the server knows it from the key. */
export interface KeyHolder {
  key: string;
  name: string;
  /** the profile of a child, see server/game/children.ts */
  child?: 1;
}
