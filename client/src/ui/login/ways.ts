// What the ways to sign in are called.
import type { LoginWay } from '../../../../shared/login.ts';
import type { MessageKey } from '../../i18n/index.ts';

export const WAY_NAMES: Record<LoginWay, MessageKey> = {
  google: 'login.google',
  apple: 'login.apple',
  steam: 'login.steam',
  mail: 'login.mail',
};
