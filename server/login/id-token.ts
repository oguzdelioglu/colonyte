// Google and Apple say who somebody is with a signed note, an "ID token". Here it is checked: the signature, for whom it
// was written, by whom, when, and for which login.
import { createPublicKey, type KeyObject, verify, type webcrypto } from 'node:crypto';
import { isSame } from '../secret.ts';
import { ask, objectIn } from './http.ts';

const ALGORITHM = 'RS256';
/** The clocks of two computers differ, in seconds. */
const CLOCK_SKEW = 120;
/** A note is for a login that has just happened. */
const MAX_AGE = 900;
const KEEP_KEYS_MS = 3600_000;
/** An unknown key is asked for, but not with every false note. */
const ASK_AGAIN_MS = 60_000;
const MAX_SUBJECT_LENGTH = 255;

export interface Expected {
  issuers: readonly string[];
  /** the id of our game at the provider */
  audience: string;
  nonce: string;
}

/** The public keys of a provider. They change from time to time. */
export class KeyRing {
  private readonly address: string;
  private keys = new Map<string, KeyObject>();
  private at = Number.NEGATIVE_INFINITY;

  constructor(address: string) {
    this.address = address;
  }

  async find(id: string): Promise<KeyObject | null> {
    const age = Date.now() - this.at;
    if (age > KEEP_KEYS_MS || (!this.keys.has(id) && age > ASK_AGAIN_MS)) await this.load();
    return this.keys.get(id) ?? null;
  }

  private async load() {
    const { status, text } = await ask(this.address);
    const { keys } = status === 200 ? objectIn(text) : {};
    if (!Array.isArray(keys)) throw new Error('no keys');
    const usable = (keys as (webcrypto.JsonWebKey & { kid?: string })[]).filter(({ kty, kid }) => kty === 'RSA' && kid);
    this.keys = new Map(usable.map((key) => [key.kid!, createPublicKey({ key, format: 'jwk' })]));
    this.at = Date.now();
  }
}

const decode = (part: string) => objectIn(Buffer.from(part, 'base64url').toString('utf8'));

/** The number of the person at the provider. Throws when anything is not as it should be. */
export async function readIdToken(
  token: unknown,
  ring: KeyRing,
  { issuers, audience, nonce }: Expected,
): Promise<string> {
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3) throw new Error('not a token');
  const [head, body, signature] = parts as [string, string, string];
  const { alg, kid } = decode(head);
  // the token does not choose how it is checked
  if (alg !== ALGORITHM || typeof kid !== 'string') throw new Error('unknown algorithm');
  const key = await ring.find(kid);
  const isSigned = key && verify('sha256', Buffer.from(`${head}.${body}`), key, Buffer.from(signature, 'base64url'));
  if (!isSigned) throw new Error('wrong signature');
  const claims = decode(body);
  const now = Date.now() / 1000;
  if (!issuers.includes(String(claims.iss))) throw new Error('wrong issuer');
  if (claims.aud !== audience || (claims.azp !== undefined && claims.azp !== audience))
    throw new Error('wrong audience');
  if (!(Number(claims.exp) > now - CLOCK_SKEW)) throw new Error('over');
  if (!(Math.abs(now - Number(claims.iat)) < MAX_AGE)) throw new Error('from another time');
  if (typeof claims.nonce !== 'string' || !isSame(claims.nonce, nonce)) throw new Error('for another login');
  const { sub } = claims;
  if (typeof sub !== 'string' || !sub || sub.length > MAX_SUBJECT_LENGTH) throw new Error('nobody');
  return sub;
}
