// Signing in with Apple. The game asks neither for a name nor for an address. When a login is removed, Apple is told, so
// that the game disappears from the list of apps in the settings of the player.
import { createPrivateKey, type KeyObject, sign } from 'node:crypto';
import { ask, askWithForm } from './http.ts';
import { KeyRing, readIdToken } from './id-token.ts';
import { only, type Person, type Provider, type Secrets } from './provider.ts';
import { addressAt, type LoginSettings, returnAddress } from './settings.ts';

const ISSUER = 'https://appleid.apple.com';
const AUTHORIZE = `${ISSUER}/auth/authorize`;
const TOKEN = `${ISSUER}/auth/token`;
const REVOKE = `${ISSUER}/auth/revoke`;
const KEYS = `${ISSUER}/auth/keys`;
/** How long a note works with which the game proves to Apple who it is, in seconds. */
const NOTE_SECONDS = 300;

type Client = NonNullable<LoginSettings['apple']>;

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

export class Apple implements Provider {
  readonly way = 'apple';
  private readonly settings: LoginSettings;
  private readonly client: Client;
  private readonly privateKey: KeyObject;
  private readonly keys: KeyRing;

  constructor(settings: LoginSettings, client: Client) {
    this.settings = settings;
    this.client = client;
    this.privateKey = createPrivateKey({
      key: Buffer.from(client.privateKey, 'base64'),
      format: 'der',
      type: 'pkcs8',
    });
    this.keys = new KeyRing(addressAt(settings, KEYS));
  }

  begin({ state, nonce }: Secrets): string {
    const query = new URLSearchParams({
      client_id: this.client.id,
      redirect_uri: returnAddress(this.settings, this.way),
      response_type: 'code',
      response_mode: 'query',
      state,
      nonce,
    });
    return `${addressAt(this.settings, AUTHORIZE)}?${query}`;
  }

  async finish({ nonce }: Secrets, answer: URLSearchParams): Promise<Person> {
    const { id_token, refresh_token } = await askWithForm(addressAt(this.settings, TOKEN), {
      grant_type: 'authorization_code',
      code: only(answer, 'code'),
      client_id: this.client.id,
      client_secret: this.proveOneself(),
      redirect_uri: returnAddress(this.settings, this.way),
    });
    const subject = await readIdToken(id_token, this.keys, { issuers: [ISSUER], audience: this.client.id, nonce });
    return { subject, token: typeof refresh_token === 'string' ? refresh_token : '' };
  }

  isRefusal(answer: URLSearchParams): boolean {
    return answer.get('error') === 'user_cancelled_authorize';
  }

  async revoke(token: string): Promise<boolean> {
    const { status } = await ask(addressAt(this.settings, REVOKE), {
      method: 'POST',
      body: new URLSearchParams({
        client_id: this.client.id,
        client_secret: this.proveOneself(),
        token,
        token_type_hint: 'refresh_token',
      }),
    });
    return status === 200;
  }

  /** Apple knows no fixed password of a game, but notes that are signed with its key. */
  private proveOneself(): string {
    const { id, team, key } = this.client;
    const now = Math.floor(Date.now() / 1000);
    const head = encode({ alg: 'ES256', kid: key });
    const body = encode({ iss: team, iat: now, exp: now + NOTE_SECONDS, aud: ISSUER, sub: id });
    const signature = sign('sha256', Buffer.from(`${head}.${body}`), {
      key: this.privateKey,
      dsaEncoding: 'ieee-p1363',
    });
    return `${head}.${body}.${signature.toString('base64url')}`;
  }
}
