// The page of the settings about the account: other devices, privacy, and the way to delete it.
import type { Session } from '../../game/session.ts';
import { shell } from '../../platform/shell.ts';
import { answerConsent, isAllowed, isCounted } from '../../usage/analytics.ts';
import { createElement } from '../dom.ts';
import { pageLink } from '../page-link.ts';
import { deviceSheet } from './device-sheets.ts';
import { eraseSheet } from './erase-sheet.ts';
import { createLogins } from './login-rows.ts';
import { subheading, switchRow, wayRow } from './setting-rows.ts';
import { paragraph } from './sheet.ts';

export function createAccountRows(session: Session, reopen: () => void): HTMLElement[] {
  const hasAccount = !!session.token;
  const usageNote = shell ? 'settings.usageNoteApp' : 'settings.usageNote';
  return [
    hasAccount
      ? wayRow('account.devices', 'account.devicesNote', 'account.open', () => deviceSheet(session, reopen))
      : paragraph('account.none'),
    ...createLogins(session, reopen),
    subheading('settings.privacyHeading'),
    ...(isCounted() ? [switchRow('settings.usage', { isOn: isAllowed, set: answerConsent, note: usageNote })] : []),
    createElement('p', 'pages', {}, pageLink('privacy'), pageLink('terms')),
    ...(hasAccount
      ? [
          subheading('account.eraseTitle'),
          wayRow('account.eraseEverything', 'account.eraseNote', 'account.erase', () => eraseSheet(session, reopen)),
        ]
      : []),
  ];
}
