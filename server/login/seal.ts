// What the server keeps of a login. Who it is goes through a digest with a secret that is not in the database: whoever gets
// hold of the database cannot even try out e-mail addresses. What has to come back later, the token of Apple, is encrypted.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import type { LoginWay } from '../../shared/login.ts';

const CIPHER = 'aes-256-gcm';
const KEY_BYTES = 32;
const START_BYTES = 12;
const TAG_BYTES = 16;

const keyFor = (secret: string, purpose: string) =>
  Buffer.from(hkdfSync('sha256', secret, '', `colonyte login ${purpose}`, KEY_BYTES));

export class Seal {
  private readonly digestKey: Buffer;
  private readonly tokenKey: Buffer;

  constructor(secret: string) {
    this.digestKey = keyFor(secret, 'digest');
    this.tokenKey = keyFor(secret, 'token');
  }

  /** The same for the same person, and of no use to anybody else. */
  digest(way: LoginWay, subject: string): string {
    return createHmac('sha256', this.digestKey).update(`${way}:${subject}`).digest('base64url');
  }

  close(text: string): string {
    const start = randomBytes(START_BYTES);
    const cipher = createCipheriv(CIPHER, this.tokenKey, start);
    const content = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return Buffer.concat([start, cipher.getAuthTag(), content]).toString('base64url');
  }

  /** '' for something that was not sealed with this secret. */
  open(sealed: string): string {
    const bytes = Buffer.from(sealed, 'base64url');
    try {
      const decipher = createDecipheriv(CIPHER, this.tokenKey, bytes.subarray(0, START_BYTES), {
        authTagLength: TAG_BYTES,
      });
      decipher.setAuthTag(bytes.subarray(START_BYTES, START_BYTES + TAG_BYTES));
      const content = bytes.subarray(START_BYTES + TAG_BYTES);
      return Buffer.concat([decipher.update(content), decipher.final()]).toString('utf8');
    } catch {
      return '';
    }
  }
}
