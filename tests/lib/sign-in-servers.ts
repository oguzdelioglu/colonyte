// Google, Apple, Steam and the post office in one small server on this computer, so that the tests can sign in without
// any of them. It is as strict as they are: whoever forgets something gets no answer.
import { createHash, generateKeyPairSync, type KeyObject, randomBytes, sign, verify } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

const KEY_ID = 'key-1';
const STEAM_LOGIN = 'https://steamcommunity.com/openid/login';
export const STEAM_IDENTITY = 'https://steamcommunity.com/openid/id/';
const OPENID = 'http://specs.openid.net/auth/2.0';

export interface Mail {
  to: string[];
  subject: string;
  text: string;
  html: string;
}
interface Visit {
  way: 'google' | 'apple';
  person: string;
  nonce: string;
  challenge: string;
  redirect: string;
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
const pairOfRsa = () => generateKeyPairSync('rsa', { modulusLength: 2048 });

export class SignInServers {
  /** Who is signed in at the providers in the browser of the player. Steam needs a number. */
  person = '76561190000000001';
  /** The provider shows a page with a link to go on, as the real ones do, instead of sending the player back at once. */
  showsPage = false;
  /** The player turns back at the provider. */
  isRefusing = false;
  /** Changes what a provider signs, and with which key. */
  claims: (claims: Record<string, unknown>) => Record<string, unknown> = (claims) => claims;
  header: Record<string, unknown> = { alg: 'RS256', kid: KEY_ID };
  signingKey: KeyObject;
  /** Changes the answer of Steam on its way through the browser. */
  steamAnswer: (answer: URLSearchParams) => URLSearchParams = (answer) => answer;
  doesSteamAgree = true;
  /** The provider has a bad day. */
  isBroken = false;
  readonly mails: Mail[] = [];
  /** The tokens that the game has given back to Apple. */
  readonly revoked: string[] = [];
  readonly asked: string[] = [];
  url = '';

  private readonly rsa = pairOfRsa();
  private readonly apple = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  private readonly visits = new Map<string, Visit>();
  private readonly steamNonces = new Map<string, string>();
  private readonly server = createServer((request, response) => {
    this.answer(request, response).catch((error) => {
      response.statusCode = 400;
      response.end(String(error));
    });
  });

  constructor() {
    this.signingKey = this.rsa.privateKey;
  }

  static async start(): Promise<SignInServers> {
    const servers = new SignInServers();
    await new Promise<void>((resolve) => {
      servers.server.listen(0, '127.0.0.1', resolve);
    });
    servers.url = `http://127.0.0.1:${(servers.server.address() as AddressInfo).port}`;
    return servers;
  }
  stop() {
    this.server.close();
    this.server.closeAllConnections();
  }

  /** What the server of the game needs to work with these providers. */
  environment(site: string): Record<string, string> {
    return {
      SITE: site,
      LOGIN_SECRET: 'only for the tests, and long enough to count',
      GOOGLE_CLIENT_ID: 'google-id',
      GOOGLE_CLIENT_SECRET: 'google-secret',
      APPLE_CLIENT_ID: 'apple-id',
      APPLE_TEAM_ID: 'apple-team',
      APPLE_KEY_ID: 'apple-key',
      APPLE_PRIVATE_KEY: this.apple.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
      STEAM_LOGIN: '1',
      RESEND_KEY: 'mail-key',
      MAIL_FROM: 'Test <login@example.com>',
      LOGIN_STAND_IN: this.url,
    };
  }

  /** The code of the last e-mail. */
  get lastCode(): string {
    return /\b\d{6}\b/.exec(this.mails.at(-1)?.text ?? '')?.[0] ?? '';
  }

  private async answer(request: IncomingMessage, response: ServerResponse) {
    const { pathname, searchParams } = new URL(request.url!, this.url);
    this.asked.push(pathname);
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part);
    const body = Buffer.concat(parts).toString('utf8');
    if (this.isBroken) throw new Error('a bad day');
    const form = new URLSearchParams(body);
    const json = (value: unknown) => response.end(JSON.stringify(value));
    const goTo = (location: string) => {
      if (this.showsPage) {
        response.setHeader('content-type', 'text/html');
        response.end(
          `<!doctype html><title>Provider</title><link rel="icon" href="data:,"><a id="on" href="${location.replaceAll('&', '&amp;')}">On</a>`,
        );
        return;
      }
      response.statusCode = 302;
      response.setHeader('location', location);
      response.end();
    };
    switch (pathname) {
      case '/accounts.google.com/o/oauth2/v2/auth':
        return goTo(this.letIn('google', searchParams));
      case '/appleid.apple.com/auth/authorize':
        return goTo(this.letIn('apple', searchParams));
      case '/oauth2.googleapis.com/token':
        need(form.get('client_id') === 'google-id' && form.get('client_secret') === 'google-secret', 'wrong client');
        return json({ id_token: this.writeToken('google', form) });
      case '/appleid.apple.com/auth/token':
        this.checkApple(form);
        return json({ id_token: this.writeToken('apple', form), refresh_token: `refresh-${this.person}` });
      case '/appleid.apple.com/auth/revoke':
        this.checkApple(form);
        this.revoked.push(form.get('token')!);
        return response.end();
      case '/www.googleapis.com/oauth2/v3/certs':
      case '/appleid.apple.com/auth/keys':
        return json({
          keys: [{ ...this.rsa.publicKey.export({ format: 'jwk' }), kid: KEY_ID, alg: 'RS256' }],
        });
      case '/steamcommunity.com/openid/login':
        if (request.method === 'GET') return goTo(this.letInAtSteam(searchParams));
        return response.end(`ns:${OPENID}\nis_valid:${this.isFromSteam(form)}\n`);
      case '/api.resend.com/emails':
        need(request.headers.authorization === 'Bearer mail-key', 'wrong key');
        this.mails.push(JSON.parse(body));
        return json({ id: 'mail' });
      default:
        throw new Error(`nothing is known of ${pathname}`);
    }
  }

  // ---- Google and Apple ----

  private letIn(way: 'google' | 'apple', query: URLSearchParams): string {
    need(query.get('response_type') === 'code' && query.get('client_id') === `${way}-id`, 'wrong question');
    const redirect = query.get('redirect_uri')!;
    const back = new URL(redirect);
    back.searchParams.set('state', query.get('state')!);
    if (this.isRefusing) {
      back.searchParams.set('error', way === 'google' ? 'access_denied' : 'user_cancelled_authorize');
      return back.href;
    }
    if (way === 'google') need(query.get('code_challenge_method') === 'S256', 'no challenge');
    const code = randomBytes(12).toString('hex');
    const challenge = query.get('code_challenge') ?? '';
    this.visits.set(code, { way, person: this.person, nonce: query.get('nonce')!, challenge, redirect });
    back.searchParams.set('code', code);
    return back.href;
  }

  private writeToken(way: 'google' | 'apple', form: URLSearchParams): string {
    const visit = this.visits.get(form.get('code')!);
    need(visit?.way === way && visit.redirect === form.get('redirect_uri'), 'wrong code');
    // a code works once
    this.visits.delete(form.get('code')!);
    const { nonce, person, challenge } = visit!;
    if (way === 'google') {
      const verifier = form.get('code_verifier') ?? '';
      need(createHash('sha256').update(verifier).digest('base64url') === challenge, 'wrong verifier');
    }
    const now = Math.floor(Date.now() / 1000);
    const iss = way === 'google' ? 'https://accounts.google.com' : 'https://appleid.apple.com';
    const claims = { iss, aud: `${way}-id`, sub: person, iat: now, exp: now + 3600, nonce };
    const content = `${encode(this.header)}.${encode(this.claims(claims))}`;
    return `${content}.${sign('sha256', Buffer.from(content), this.signingKey).toString('base64url')}`;
  }

  /** The game proves with a signed note that it is the game. */
  private checkApple(form: URLSearchParams) {
    const [head, body, signature] = form.get('client_secret')!.split('.') as [string, string, string];
    const key = { key: this.apple.publicKey, dsaEncoding: 'ieee-p1363' } as const;
    const isSigned = verify('sha256', Buffer.from(`${head}.${body}`), key, Buffer.from(signature, 'base64url'));
    const { alg, kid } = decode(head);
    const { iss, sub, aud, exp } = decode(body);
    need(isSigned && alg === 'ES256' && kid === 'apple-key', 'wrong signature');
    need(iss === 'apple-team' && sub === 'apple-id' && aud === 'https://appleid.apple.com', 'wrong note');
    need(exp * 1000 > Date.now() && form.get('client_id') === 'apple-id', 'old note');
  }

  // ---- Steam ----

  private letInAtSteam(query: URLSearchParams): string {
    const returnTo = query.get('openid.return_to')!;
    need(returnTo.startsWith(query.get('openid.realm')!), 'another realm');
    if (this.isRefusing) return `${returnTo}&openid.mode=cancel`;
    const nonce = `${new Date().toISOString().slice(0, 19)}Z${randomBytes(6).toString('hex')}`;
    const identity = STEAM_IDENTITY + this.person;
    this.steamNonces.set(nonce, identity);
    const answer = this.steamAnswer(
      new URLSearchParams({
        'openid.ns': OPENID,
        'openid.mode': 'id_res',
        'openid.op_endpoint': STEAM_LOGIN,
        'openid.claimed_id': identity,
        'openid.identity': identity,
        'openid.return_to': returnTo,
        'openid.response_nonce': nonce,
        'openid.assoc_handle': '1234567890',
        'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
        'openid.sig': 'signature',
      }),
    );
    return `${returnTo}&${answer}`;
  }

  /** Each answer can be confirmed once, and only as it was written. */
  private isFromSteam(form: URLSearchParams): boolean {
    const nonce = form.get('openid.response_nonce')!;
    const isRight =
      form.get('openid.mode') === 'check_authentication' &&
      this.steamNonces.get(nonce) === form.get('openid.claimed_id');
    this.steamNonces.delete(nonce);
    return isRight && this.doesSteamAgree;
  }
}

function need(isRight: boolean | undefined, what: string) {
  if (!isRight) throw new Error(what);
}

/** A key that no provider has. */
export const strangeKey = (): KeyObject => pairOfRsa().privateKey;
