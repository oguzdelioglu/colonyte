// What Google, Apple and Steam have in common: the player goes to their page and comes back with an answer.
import type { LoginWay } from '../../shared/login.ts';

/** What only this login knows. The answer has to fit it. */
export interface Secrets {
  /** in the address, there and back */
  state: string;
  /** in the signed note of the provider */
  nonce: string;
  /** proves that the one who asks for the note is the one who has begun */
  verifier: string;
}

export interface Person {
  /** always the same for the same person at this provider */
  subject: string;
  /** what ends the connection later; only Apple wants to hear of it */
  token?: string;
}

export interface Provider {
  way: LoginWay;
  /** The address at which the player signs in. */
  begin(secrets: Secrets): string;
  /** Who has come back. Throws when the answer is not genuine. */
  finish(secrets: Secrets, answer: URLSearchParams): Promise<Person>;
  /** Whether the player has turned back at the provider. */
  isRefusal(answer: URLSearchParams): boolean;
  /** Returns whether the provider has forgotten the login. */
  revoke?(token: string): Promise<boolean>;
}

/** A value of the answer. More than one of the same name is no answer at all. */
export function only(answer: URLSearchParams, name: string): string {
  const values = answer.getAll(name);
  if (values.length !== 1 || !values[0]) throw new Error(`no single ${name}`);
  return values[0];
}
