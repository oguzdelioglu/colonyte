// The desk at which players sign in (see shared/login.ts). A login is only one more way to the keys of the accounts
// (keys.ts): the page tells for whom it is, the player shows at Google, Apple or Steam, or with a code from an e-mail, who
// is there, and the browser gets a key for every account that belongs to this login. Nothing is ever merged or replaced.
// The parts are in login/, the stored logins in logins.ts.
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CODE_DIGITS,
  LOGIN_COOKIE,
  LOGIN_MARK,
  LOGIN_PATH,
  LOGIN_WAYS,
  type LoginEndAnswer,
  type LoginStartAnswer,
  type LoginWay,
} from '../shared/login.ts';
import { MAX_PEOPLE } from '../shared/people.ts';
import { FAREWELL_DAYS } from '../shared/retention.ts';
import { openAccount } from './game/arrival.ts';
import { type Guard, networkOf } from './guard.ts';
import { readToken } from './keys.ts';
import { Apple } from './login/apple.ts';
import { ATTEMPT_SECONDS, type Attempt, Attempts, createCode, isCode } from './login/attempts.ts';
import { Google } from './login/google.ts';
import { Mailer, mailboxOf, readAddress } from './login/mail.ts';
import type { Person, Provider } from './login/provider.ts';
import { Seal } from './login/seal.ts';
import { type LoginSettings, waysOf } from './login/settings.ts';
import { Steam } from './login/steam.ts';
import type { Profile, Store } from './persist.ts';
import { isSecure, readCookie, readObject, sendJson } from './request.ts';
import { isSame } from './secret.ts';

const MAX_BODY_BYTES = 2048;
/** For so long the server tries again to tell a provider about a login that is gone. */
const FAREWELL_MS = FAREWELL_DAYS * 86400_000;

export interface LoginOptions {
  settings: LoginSettings;
  store: Store;
  /** The profile of an account as it is now, also of somebody who is playing. */
  profileOf: (account: string) => Profile | null;
  guard: Guard | null;
}

export class LoginDesk {
  readonly ways: LoginWay[];
  private readonly options: LoginOptions;
  private readonly seal: Seal;
  private readonly attempts = new Attempts((attempt) => this.forget(attempt));
  private readonly providers = new Map<LoginWay, Provider>();
  private readonly mailer: Mailer | null;

  constructor(options: LoginOptions) {
    this.options = options;
    const { settings, store } = options;
    const { google, apple, steam, mail } = settings;
    this.ways = waysOf(settings);
    this.seal = new Seal(settings.secret);
    if (google) this.providers.set('google', new Google(settings, google));
    if (apple) this.providers.set('apple', new Apple(settings, apple));
    if (steam) this.providers.set('steam', new Steam(settings));
    this.mailer = mail && new Mailer(settings, mail, store);
  }

  /** null: there are no e-mails on this server. */
  get mailsToday(): number | null {
    return this.mailer?.today ?? null;
  }

  isResponsibleFor(url: string): boolean {
    return url.startsWith(`${LOGIN_PATH}/`);
  }

  /** `isOwnPage`: the request names a page of the game as the one that sends it. */
  async answer(request: IncomingMessage, response: ServerResponse, isOwnPage: boolean, address: string) {
    response.setHeader('cache-control', 'no-store');
    // the address of an answer holds secrets that no other page has to see
    response.setHeader('referrer-policy', 'no-referrer');
    const { pathname, searchParams } = new URL(request.url ?? '', 'http://localhost');
    const step = pathname.slice(LOGIN_PATH.length + 1);
    if (request.method === 'GET') {
      const way = [...this.providers.keys()].find((name) => name === step);
      if (!way) return end(response, 404);
      return this.comeBack(way, request, response, searchParams);
    }
    if (request.method !== 'POST' || !isOwnPage) return end(response, 403);
    const body = await readObject(request, MAX_BODY_BYTES);
    if (!body) return end(response, 400);
    if (step === 'start') return sendJson(response, await this.start(body, request, response, address));
    if (step === 'end') return sendJson(response, this.conclude(body, request, address));
    return end(response, 404);
  }

  // ---- the beginning ----

  private async start(
    body: Record<string, unknown>,
    request: IncomingMessage,
    response: ServerResponse,
    address: string,
  ): Promise<LoginStartAnswer> {
    const way = LOGIN_WAYS.find((name) => name === body.way);
    if (!way || !this.ways.includes(way)) return { problem: 'failed' };
    const { guard } = this.options;
    if (guard && !guard.allowsSignIn(address)) return { problem: 'often' };
    this.attempts.drop(readCookie(request, LOGIN_COOKIE));
    const attempt = this.attempts.begin(way, listIn(body.for), backTo(body.half));
    const provider = this.providers.get(way);
    const answer: LoginStartAnswer = provider
      ? { url: provider.begin(attempt.secrets) }
      : await this.sendCode(attempt, body, address);
    if ('problem' in answer) {
      this.attempts.drop(attempt.id);
      return answer;
    }
    const attributes = `Path=${LOGIN_PATH}; Max-Age=${ATTEMPT_SECONDS}; HttpOnly; SameSite=Lax`;
    response.setHeader(
      'set-cookie',
      `${LOGIN_COOKIE}=${attempt.id}; ${attributes}${isSecure(request) ? '; Secure' : ''}`,
    );
    return answer;
  }

  /** The answer does not say whether somebody plays with this address. */
  private async sendCode(attempt: Attempt, body: Record<string, unknown>, network: string): Promise<LoginStartAnswer> {
    const address = readAddress(body.address);
    if (!address || !this.mailer) return { problem: 'address' };
    attempt.digest = this.seal.digest('mail', address);
    if (this.mailer.isUsedUp) return { problem: 'busy' };
    const { guard, store } = this.options;
    const isAllowed = !guard || guard.allowsMail(network);
    if (!isAllowed || !this.mailer.allows(this.seal.digest('mail', mailboxOf(address)), networkOf(network)))
      return { problem: 'often' };
    attempt.code = createCode();
    const lang = body.lang === 'tr' ? 'tr' : 'en';
    const sending = () =>
      this.mailer!.send(address, attempt.code, lang, attempt.secrets.state).catch((error) => {
        noteFailure('mail', error);
        return false;
      });
    if (this.mailer.isScarce) {
      // the same answer, and as quickly, whether somebody has this address or not
      if (store.logins.find({ way: 'mail', digest: attempt.digest, token: '' })) void sending();
      return { sent: 1, few: 1 };
    }
    return (await sending()) ? { sent: 1 } : { problem: 'failed' };
  }

  // ---- the way back ----

  /** The browser of the player brings the answer of a provider. */
  private async comeBack(
    way: LoginWay,
    request: IncomingMessage,
    response: ServerResponse,
    answer: URLSearchParams,
  ): Promise<void> {
    const attempt = this.attempts.find(readCookie(request, LOGIN_COOKIE));
    const states = answer.getAll('state');
    // without the cookie or with the state of another login it is not the one who has begun
    const isOwn = attempt?.way === way && states.length === 1 && isSame(states[0]!, attempt.secrets.state);
    if (attempt && isOwn && !attempt.isAnswered) {
      attempt.isAnswered = true;
      await this.hear(attempt, this.providers.get(way)!, answer);
    }
    response.setHeader('location', attempt?.back ?? `/${LOGIN_MARK}`);
    end(response, 303);
  }

  private async hear(attempt: Attempt, provider: Provider, answer: URLSearchParams) {
    if (provider.isRefusal(answer)) {
      attempt.problem = 'refused';
      return;
    }
    try {
      this.accept(attempt, await provider.finish(attempt.secrets, answer));
    } catch (error) {
      noteFailure(provider.way, error);
      attempt.problem = 'failed';
    }
  }

  private accept(attempt: Attempt, { subject, token }: Person) {
    const { way } = attempt;
    attempt.proof = { way, digest: this.seal.digest(way, subject), token: token ? this.seal.close(token) : '' };
  }

  // ---- the end ----

  private conclude(body: Record<string, unknown>, request: IncomingMessage, address: string): LoginEndAnswer {
    const attempt = this.attempts.find(readCookie(request, LOGIN_COOKIE));
    if (!attempt) return { problem: 'late' };
    const problem = this.review(attempt, body.code);
    if (problem) return problem;
    const proof = attempt.proof!;
    const { store } = this.options;
    const known = store.logins.find(proof);
    const wanted = [...new Set([...this.accountsOf(attempt.keys), ...this.accountsOf(body.for)])];
    const isFresh = body.fresh === 1 && !known;
    if (!known && !wanted.length && !isFresh) return { way: attempt.way, isNew: 1 };

    const before = known ? store.logins.accountsOf(known) : [];
    const added = wanted.filter((account) => !before.includes(account));
    if (before.length + added.length + Number(isFresh) > MAX_PEOPLE) return { problem: 'full' };
    const hasGrownUp = isFresh || [...before, ...added].some((account) => !this.isYoung(account));
    if (added.length && !hasGrownUp) return { problem: 'child' };
    if (isFresh) {
      if (!(Number(body.room) > 0)) return { problem: 'full' };
      const account = this.openFresh(address);
      if (!account) return { problem: 'often' };
      added.unshift(account);
    }
    const login = added.length ? store.logins.link(proof, added) : known;
    attempt.keys = [];
    const { people, left } = this.handOut(attempt, store.logins.accountsOf(login), body);
    const linked = added.map((account) => this.options.profileOf(account)?.name ?? '');
    return { way: attempt.way, people, linked, left };
  }

  /** Whether the player has shown who is there; otherwise what stands in the way. */
  private review(attempt: Attempt, code: unknown): LoginEndAnswer | null {
    if (attempt.problem) {
      this.attempts.drop(attempt.id);
      return { problem: attempt.problem };
    }
    if (attempt.proof) return null;
    if (attempt.way !== 'mail') return { problem: 'late' };
    const typed = typeof code === 'string' && code.length < CODE_DIGITS * 3 ? code : '';
    if (isCode(attempt, typed)) {
      attempt.code = '';
      attempt.proof = { way: 'mail', digest: attempt.digest, token: '' };
      return null;
    }
    const { tries } = attempt;
    if (!tries) this.attempts.drop(attempt.id);
    return { problem: 'code', tries };
  }

  /** A key for everybody whom the browser does not know yet, as far as there is room. Only the first time. */
  private handOut(attempt: Attempt, accounts: string[], body: Record<string, unknown>) {
    const { store } = this.options;
    const own = new Map(listIn(body.keys).map((key) => [store.keys.accountOf(key), key]));
    let room = Math.min(MAX_PEOPLE, Math.max(0, Math.floor(Number(body.room) || 0)));
    const keys: string[] = [];
    let left = 0;
    for (const account of accounts) {
      const key = own.get(account);
      if (key) keys.push(key);
      else if (attempt.isOpened || !room) left++;
      else {
        room--;
        keys.push(store.keys.addKey(account));
      }
    }
    attempt.isOpened = true;
    return { people: keys.map((key) => store.holderOf(key)), left };
  }

  /** The account of somebody who signs in before the first life. Empty when this network has opened too many. */
  private openFresh(address: string): string {
    const { store, guard } = this.options;
    if (guard && !guard.allowsNewLife(address)) return '';
    const { id, profile } = openAccount(store);
    store.put(id, profile);
    return id;
  }

  private accountsOf(keys: unknown): string[] {
    const accounts = listIn(keys).map((key) => this.options.store.keys.accountOf(key));
    return [...new Set(accounts)].filter((account) => account && this.options.profileOf(account));
  }

  /** A child, or whoever has said to be too young for the chat. */
  private isYoung(account: string): boolean {
    const meta = this.options.profileOf(account)?.meta;
    return !!meta?.child || meta?.chat?.age === 0;
  }

  // ---- regular work ----

  tidy() {
    this.mailer?.tidy();
    this.attempts.tidy();
  }

  /** Somebody has signed in and then belonged to nobody: the provider does not have to remember it. */
  private forget({ proof }: Attempt) {
    const { logins } = this.options.store;
    if (proof?.token && !logins.find(proof)) logins.addFarewell(proof);
  }

  /** Tells the providers which logins are gone. */
  async sayFarewell() {
    const { logins } = this.options.store;
    for (const { id, way, token, at } of logins.farewells()) {
      const provider = this.providers.get(way);
      const opened = this.seal.open(token);
      const isHopeless = !opened || Date.now() - at > FAREWELL_MS;
      try {
        if (isHopeless || (await provider?.revoke?.(opened))) logins.forgetFarewell(id);
      } catch (error) {
        noteFailure(way, error);
      }
    }
  }
}

/** The page that shows how the login has gone. In the second half of a screen the number of the half follows. */
function backTo(half: unknown): string {
  if (half === 1) return `/couch/${LOGIN_MARK}`;
  return half === 2 ? `/couch/${LOGIN_MARK}-2` : `/${LOGIN_MARK}`;
}

const listIn = (value: unknown): string[] =>
  Array.isArray(value) ? value.slice(0, MAX_PEOPLE).map(readToken).filter(Boolean) : [];

function end(response: ServerResponse, status: number) {
  response.statusCode = status;
  response.end();
}

/** Without anything about the player. */
const noteFailure = (way: LoginWay, error: unknown) =>
  console.log(`login with ${way} failed: ${error instanceof Error ? error.message : 'unknown'}`);
