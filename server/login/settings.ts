// What the owner of a server has to set for logins. All of it comes from the environment: on the server of the game from
// the file login.env, which never leaves it. A way without its values does not exist, and its button is not shown.
import { createPrivateKey } from 'node:crypto';
import { LOGIN_PATH, LOGIN_WAYS, type LoginWay } from '../../shared/login.ts';

const MIN_SECRET_LENGTH = 32;
const ON_THIS_COMPUTER = /^http:\/\/127\.0\.0\.1:\d+$/;

export interface LoginSettings {
  /** The address of the game, like https://example.com. The providers send the players back to it. */
  site: string;
  /** see seal.ts; whoever changes it locks everybody out of their logins */
  secret: string;
  google: { id: string; secret: string } | null;
  apple: { id: string; team: string; key: string; privateKey: string } | null;
  /** Steam knows no secrets. */
  steam: boolean;
  /** An account at resend.com. from: the sender, like "Game <login@example.com>". */
  mail: { key: string; from: string } | null;
  /** Only for tests: a server that answers in place of all providers. */
  standIn: string;
}

/** Null: nobody can sign in on this server. */
export function readLoginSettings(env: Record<string, string | undefined>): LoginSettings | null {
  const value = (name: string) => env[name]?.trim() ?? '';
  const secret = value('LOGIN_SECRET');
  const site = value('SITE').replace(/\/+$/, '');
  if (secret.length < MIN_SECRET_LENGTH || !/^https?:\/\/[^/]+$/.test(site)) return null;
  const google = { id: value('GOOGLE_CLIENT_ID'), secret: value('GOOGLE_CLIENT_SECRET') };
  const apple = {
    id: value('APPLE_CLIENT_ID'),
    team: value('APPLE_TEAM_ID'),
    key: value('APPLE_KEY_ID'),
    // the content of the .p8 file, with or without its first and last line
    privateKey: value('APPLE_PRIVATE_KEY').replace(/-----[A-Z ]+-----|\\n|\s/g, ''),
  };
  const hasApple = isComplete(apple) && isReadable(apple.privateKey);
  if (isComplete(apple) && !hasApple) console.log('APPLE_PRIVATE_KEY cannot be read: nobody can sign in with Apple');
  const standIn = value('LOGIN_STAND_IN');
  const mail = { key: value('RESEND_KEY'), from: value('MAIL_FROM') };
  return {
    site,
    secret,
    google: isComplete(google) ? google : null,
    apple: hasApple ? apple : null,
    steam: value('STEAM_LOGIN') === '1',
    mail: isComplete(mail) ? mail : null,
    // whoever answers in place of the providers decides who somebody is
    standIn: env.NODE_ENV !== 'production' && ON_THIS_COMPUTER.test(standIn) ? standIn : '',
  };
}

/** A broken key must not keep the game from starting. */
function isReadable(privateKey: string): boolean {
  try {
    createPrivateKey({ key: Buffer.from(privateKey, 'base64'), format: 'der', type: 'pkcs8' });
    return true;
  } catch {
    return false;
  }
}

const isComplete = (values: Record<string, string>) => Object.values(values).every(Boolean);

/** The ways that exist on this server. */
export const waysOf = (settings: LoginSettings): LoginWay[] => LOGIN_WAYS.filter((way) => settings[way]);

/** Where a provider sends the player back to. */
export const returnAddress = ({ site }: LoginSettings, way: LoginWay) => `${site}${LOGIN_PATH}/${way}`;

/** The address of a provider, or the one of the server that answers in its place. */
export const addressAt = ({ standIn }: LoginSettings, address: string) =>
  standIn ? `${standIn}/${address.replace(/^https:\/\//, '')}` : address;
