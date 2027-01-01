// The page of the settings about the account: other devices, privacy, and the way to delete it.
import type { Session } from '../../game/session.ts';
import { languageInfo, type MessageKey, t } from '../../i18n/index.ts';
import { answerConsent, isAllowed, isCounted } from '../../usage/analytics.ts';
import { createElement } from '../dom.ts';
import { deviceSheet } from './device-sheets.ts';
import { eraseSheet } from './erase-sheet.ts';
import { subheading, switchRow, wayRow } from './setting-rows.ts';
import { paragraph } from './sheet.ts';

/** A gamepad cannot use another page. */
const pageLink = (address: string, label: MessageKey) =>
  createElement('a', 'link', { href: address, target: '_blank', rel: 'noopener', 'data-pad': 'no' }, t(label));

export function createAccountRows(session: Session, reopen: () => void): HTMLElement[] {
  const { privacy, terms } = languageInfo().legalPaths;
  const hasAccount = !!session.token;
  return [
    hasAccount
      ? wayRow('account.devices', 'account.devicesNote', 'account.open', () => deviceSheet(session, reopen))
      : paragraph('account.none'),
    subheading('settings.privacyHeading'),
    ...(isCounted()
      ? [switchRow('settings.usage', { isOn: isAllowed, set: answerConsent, note: 'settings.usageNote' })]
      : []),
    createElement('p', 'pages', {}, pageLink(privacy, 'account.privacy'), pageLink(terms, 'account.terms')),
    ...(hasAccount
      ? [
          subheading('account.eraseTitle'),
          wayRow('account.eraseEverything', 'account.eraseNote', 'account.erase', () => eraseSheet(session, reopen)),
        ]
      : []),
  ];
}
