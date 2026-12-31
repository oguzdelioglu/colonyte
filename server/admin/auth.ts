// The door of the admin page: one password from the environment, and a signed cookie that lasts for some hours.
// Without a password the admin page does not exist. A new password ends all sessions.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { MIN_PASSWORD_LENGTH } from '../../shared/admin.ts';

const COOKIE = 'colonyte_admin';
const COOKIE_PATH = '/api/admin';
const SESSION_SECONDS = 12 * 3600;

const digest = (text: string) => createHash('sha256').update(text).digest();
/** Takes the same time wherever the two differ. */
const isSame = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

export class AdminAuth {
  private readonly password: string;
  private readonly key: Buffer;
  /** Sessions that were ended by hand, until they would have ended by themselves. */
  private readonly ended = new Map<string, number>();

  constructor(password: string) {
    this.password = password;
    this.key = digest(`colonyte admin session ${password}`);
  }

  /** A password that is too short counts as none. */
  get isEnabled() {
    return this.password.length >= MIN_PASSWORD_LENGTH;
  }

  isPassword(given: unknown): boolean {
    return this.isEnabled && typeof given === 'string' && isSame(given, this.password);
  }

  /** The cookie of a new session. `isSecure`: the page was loaded over https. */
  open(isSecure: boolean): string {
    const content = `${Math.floor(Date.now() / 1000) + SESSION_SECONDS}.${randomBytes(12).toString('hex')}`;
    return cookie(`${content}.${this.sign(content)}`, SESSION_SECONDS, isSecure);
  }

  /** Ends the session of a request and returns the cookie that deletes it. */
  close(request: IncomingMessage, isSecure: boolean): string {
    const until = this.sessionEnd(request);
    if (until) this.ended.set(sessionIn(request), until);
    for (const [session, end] of this.ended) if (end < Date.now()) this.ended.delete(session);
    return cookie('', 0, isSecure);
  }

  /** When the session of a request ends, in ms since 1970; 0 without a valid one. */
  sessionEnd(request: IncomingMessage): number {
    if (!this.isEnabled) return 0;
    const session = sessionIn(request);
    const [seconds = '', nonce = '', signature = ''] = session.split('.');
    if (!isSame(signature, this.sign(`${seconds}.${nonce}`)) || this.ended.has(session)) return 0;
    const end = Number(seconds) * 1000;
    return end > Date.now() ? end : 0;
  }

  private sign(content: string) {
    return createHmac('sha256', this.key).update(content).digest('base64url');
  }
}

const cookie = (value: string, seconds: number, isSecure: boolean) =>
  `${COOKIE}=${value}; Path=${COOKIE_PATH}; Max-Age=${seconds}; HttpOnly; SameSite=Strict${isSecure ? '; Secure' : ''}`;

function sessionIn({ headers }: IncomingMessage): string {
  for (const part of (headers.cookie ?? '').split(';')) {
    const [name, value] = part.trim().split('=');
    if (name === COOKIE) return value ?? '';
  }
  return '';
}
