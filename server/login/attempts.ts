// The logins that are going on right now. They live only in memory and for some minutes. A browser knows its own one by a
// cookie, and nothing of a login works without it: an address that somebody sends to others opens nothing.
import { randomBytes, randomInt } from 'node:crypto';
import { CODE_DIGITS, CODE_MINUTES, CODE_TRIES, type LoginProblem, type LoginWay } from '../../shared/login.ts';
import type { Proof } from '../logins.ts';
import { isSame } from '../secret.ts';
import type { Secrets } from './provider.ts';

export const ATTEMPT_SECONDS = CODE_MINUTES * 60;
/** More than this at once is no crowd of players. The oldest ones give way. */
const MAX_ATTEMPTS = 20_000;
const SECRET_BYTES = 32;

export interface Attempt {
  id: string;
  way: LoginWay;
  secrets: Secrets;
  /** The keys of those who want to have the login from now on. Whether they still open an account is asked at the end. */
  keys: string[];
  /** The page to which the player comes back. */
  back: string;
  /** ms since 1970 */
  until: number;
  /** The code of an e-mail, and how often it can still be tried. */
  code: string;
  tries: number;
  /** The digest of the address to which it went. */
  digest: string;
  /** The provider has answered, or is being asked: a second answer counts for nothing. */
  isAnswered: boolean;
  proof: Proof | null;
  problem: LoginProblem | null;
  /** The browser has got its keys. They are handed out once. */
  isOpened: boolean;
}

const secret = () => randomBytes(SECRET_BYTES).toString('base64url');

export class Attempts {
  private readonly attempts = new Map<string, Attempt>();
  private readonly onGone: (attempt: Attempt) => void;

  /** `onGone`: hears of every attempt that is over, however it has ended. */
  constructor(onGone: (attempt: Attempt) => void = () => {}) {
    this.onGone = onGone;
  }

  begin(way: LoginWay, keys: string[], back: string): Attempt {
    const attempt: Attempt = {
      id: secret(),
      way,
      secrets: { state: secret(), nonce: secret(), verifier: secret() },
      keys,
      back,
      until: Date.now() + ATTEMPT_SECONDS * 1000,
      code: '',
      tries: CODE_TRIES,
      digest: '',
      isAnswered: false,
      proof: null,
      problem: null,
      isOpened: false,
    };
    if (this.attempts.size >= MAX_ATTEMPTS) this.drop(this.leastWanted());
    this.attempts.set(attempt.id, attempt);
    return attempt;
  }

  /** The login of a browser, by its cookie. */
  find(id: string): Attempt | null {
    const attempt = this.attempts.get(id);
    return attempt && attempt.until > Date.now() ? attempt : null;
  }

  drop(id: string) {
    const attempt = this.attempts.get(id);
    if (!attempt) return;
    this.attempts.delete(id);
    this.onGone(attempt);
  }

  tidy() {
    for (const { id, until } of this.attempts.values()) if (until <= Date.now()) this.drop(id);
  }

  /** The oldest one, but nobody who waits for an e-mail or has shown already who they are. */
  private leastWanted(): string {
    for (const { id, proof, code } of this.attempts.values()) if (!proof && !code) return id;
    return this.attempts.keys().next().value!;
  }
}

/** A new code for an e-mail. It may begin with zeros. */
export const createCode = () => String(randomInt(10 ** CODE_DIGITS)).padStart(CODE_DIGITS, '0');

/** Every attempt counts, also the right one. */
export function isCode(attempt: Attempt, typed: string): boolean {
  if (!attempt.code || attempt.tries <= 0) return false;
  attempt.tries--;
  return isSame(typed.replace(/\D/g, ''), attempt.code);
}
