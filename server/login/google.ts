// Signing in with Google (OpenID Connect). The game asks only for the number of the account, not for a name or an address.
import { createHash } from 'node:crypto';
import { askWithForm } from './http.ts';
import { KeyRing, readIdToken } from './id-token.ts';
import { only, type Person, type Provider, type Secrets } from './provider.ts';
import { addressAt, type LoginSettings, returnAddress } from './settings.ts';

const AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = 'https://oauth2.googleapis.com/token';
const KEYS = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export class Google implements Provider {
  readonly way = 'google';
  private readonly settings: LoginSettings;
  private readonly client: { id: string; secret: string };
  private readonly keys: KeyRing;

  constructor(settings: LoginSettings, client: { id: string; secret: string }) {
    this.settings = settings;
    this.client = client;
    this.keys = new KeyRing(addressAt(settings, KEYS));
  }

  begin({ state, nonce, verifier }: Secrets): string {
    const query = new URLSearchParams({
      client_id: this.client.id,
      redirect_uri: returnAddress(this.settings, this.way),
      response_type: 'code',
      scope: 'openid',
      state,
      nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      // somebody with several accounts chooses one each time
      prompt: 'select_account',
    });
    return `${addressAt(this.settings, AUTHORIZE)}?${query}`;
  }

  async finish({ nonce, verifier }: Secrets, answer: URLSearchParams): Promise<Person> {
    const { id_token } = await askWithForm(addressAt(this.settings, TOKEN), {
      grant_type: 'authorization_code',
      code: only(answer, 'code'),
      client_id: this.client.id,
      client_secret: this.client.secret,
      redirect_uri: returnAddress(this.settings, this.way),
      code_verifier: verifier,
    });
    const subject = await readIdToken(id_token, this.keys, { issuers: ISSUERS, audience: this.client.id, nonce });
    return { subject };
  }

  isRefusal(answer: URLSearchParams): boolean {
    return answer.get('error') === 'access_denied';
  }
}
