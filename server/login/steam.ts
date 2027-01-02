// Signing in with Steam (OpenID 2.0). Steam sends its answer through the browser of the player, so every part of it is
// checked here, and then Steam itself is asked whether it has written it.
import { ask } from './http.ts';
import { only, type Person, type Provider, type Secrets } from './provider.ts';
import { addressAt, type LoginSettings, returnAddress } from './settings.ts';

const PROTOCOL = 'http://specs.openid.net/auth/2.0';
const ENDPOINT = 'https://steamcommunity.com/openid/login';
const ANYBODY = `${PROTOCOL}/identifier_select`;
const IDENTITY = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{15,20})$/;
/** What the signature of Steam has to cover. */
const SIGNED = ['op_endpoint', 'claimed_id', 'identity', 'return_to', 'response_nonce'];
/** An answer begins with the time at which it was written. */
const TIME_LENGTH = '2027-01-01T00:00:00Z'.length;
const MAX_AGE_MS = 600_000;

export class Steam implements Provider {
  readonly way = 'steam';
  private readonly settings: LoginSettings;

  constructor(settings: LoginSettings) {
    this.settings = settings;
  }

  private returnTo({ state }: Secrets) {
    return `${returnAddress(this.settings, this.way)}?state=${state}`;
  }

  begin(secrets: Secrets): string {
    const query = new URLSearchParams({
      'openid.ns': PROTOCOL,
      'openid.mode': 'checkid_setup',
      'openid.return_to': this.returnTo(secrets),
      'openid.realm': this.settings.site,
      'openid.identity': ANYBODY,
      'openid.claimed_id': ANYBODY,
    });
    return `${addressAt(this.settings, ENDPOINT)}?${query}`;
  }

  async finish(secrets: Secrets, answer: URLSearchParams): Promise<Person> {
    const value = (name: string) => only(answer, `openid.${name}`);
    const identity = value('claimed_id');
    const steamId = IDENTITY.exec(identity)?.[1];
    const signed = value('signed').split(',');
    const age = Math.abs(Date.now() - Date.parse(value('response_nonce').slice(0, TIME_LENGTH)));
    const isRight =
      value('ns') === PROTOCOL &&
      value('mode') === 'id_res' &&
      value('op_endpoint') === ENDPOINT &&
      value('return_to') === this.returnTo(secrets) &&
      value('identity') === identity &&
      SIGNED.every((name) => signed.includes(name)) &&
      age < MAX_AGE_MS;
    if (!steamId || !isRight) throw new Error('not the answer of Steam');
    await this.confirm(answer);
    return { subject: steamId };
  }

  private async confirm(answer: URLSearchParams) {
    const body = new URLSearchParams([...answer].filter(([name]) => name.startsWith('openid.')));
    body.set('openid.mode', 'check_authentication');
    const { status, text } = await ask(addressAt(this.settings, ENDPOINT), { method: 'POST', body });
    if (status !== 200 || !text.split('\n').includes('is_valid:true')) throw new Error('Steam does not know of it');
  }

  isRefusal(answer: URLSearchParams): boolean {
    return answer.get('openid.mode') === 'cancel';
  }
}
