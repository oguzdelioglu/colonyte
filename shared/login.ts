// Signing in: with an account that a player has somewhere else, or with an e-mail address. What the page and the server
// (server/login/) tell each other about it. Nobody needs it to play. It brings the accounts of a household back in any
// browser.
import type { KeyHolder } from './people.ts';

/** In the order in which the page offers them. */
export const LOGIN_WAYS = ['google', 'apple', 'steam', 'mail'] as const;
export type LoginWay = (typeof LOGIN_WAYS)[number];

/** All requests go to addresses below this one, and the cookie of a login is sent only there. */
export const LOGIN_PATH = '/api/login';
/** The end of the address with which a page comes back from a provider. Behind it stands the number of the second half. */
export const LOGIN_MARK = '#login';

/** Tells the server which login a browser has begun. */
export const LOGIN_COOKIE = 'colonyte_login';

/** Nobody younger signs in. A child plays with the login of a grown-up. */
export const LOGIN_AGE = 13;
/** The code in an e-mail: its digits, how long it works, and how often somebody can mistype it. */
export const CODE_DIGITS = 6;
export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
/** Seconds until there can be another e-mail. */
export const MAIL_PAUSE = 60;
/** So many e-mails go out on one day. The service allows 100. */
export const MAILS_PER_DAY = 95;
/** After so many only addresses that have a login already get one. So nobody can lock the others out. */
export const MAILS_FOR_NEW = 55;
export const MAX_ADDRESS_LENGTH = 254;

/**
 * Why a login has come to nothing. refused: the player has changed their mind at the provider. late: it has taken too
 * long. failed: the provider does not answer, or not as it should. address: there is no such e-mail address. code: a wrong
 * one. often: too many attempts. busy: no more e-mails today. child: only children would have this login. full: it opens as
 * many accounts as a browser has room for.
 */
export type LoginProblem = 'refused' | 'late' | 'failed' | 'address' | 'code' | 'often' | 'busy' | 'child' | 'full';

/** POST /api/login/start */
export interface LoginStart {
  way: LoginWay;
  /** The keys of those who want to have this login from now on. Nobody: the login opens what belongs to it. */
  for?: string[];
  /** Where to come back to: the page with two halves, and the half that has asked. */
  half?: 1 | 2;
  /** Only for an e-mail. */
  address?: string;
  lang?: string;
}
/**
 * url: where the player signs in. sent: an e-mail with a code is on its way. few: only if the address has a login already;
 * which one is the case the page does not learn.
 */
export type LoginStartAnswer = { url: string } | { sent: 1; few?: 1 } | { problem: LoginProblem };

/** POST /api/login/end */
export interface LoginEnd {
  /** from the e-mail */
  code?: string;
  /** The keys that the browser has already, and for how many more people it has room. */
  keys: string[];
  room: number;
  /** Whose login it is from now on, when nobody has used it before. */
  for?: string[];
  /** It is the login of somebody who has not played yet. */
  fresh?: 1;
}
export interface LoginResult {
  way: LoginWay;
  /** Everybody whom the login opens in this browser. */
  people: KeyHolder[];
  /** The names of those who have it only since now. */
  linked: string[];
  /** So many more have no room in this browser. */
  left: number;
}
export type LoginEndAnswer =
  | LoginResult
  /** Nobody has used this login before, so the page asks whose it is. */
  | { way: LoginWay; isNew: 1 }
  /** tries: for a wrong code */
  | { problem: LoginProblem; tries?: number };

/** A login of an account, as its player sees it. */
export interface LoginNote {
  id: number;
  way: LoginWay;
  /** ms since 1970 */
  at: number;
}
