// The page of the settings about the account: other devices, privacy, and the way to delete it.
import type { Session } from '../../game/session.ts';
import { languageInfo, type MessageKey, t } from '../../i18n/index.ts';
import type { LegalPage } from '../../i18n/languages.ts';
import { answerConsent, isAllowed, isCounted } from '../../usage/analytics.ts';
import { createElement } from '../dom.ts';
import { deviceSheet } from './device-sheets.ts';
import { eraseSheet } from './erase-sheet.ts';
import { subheading, switchRow, wayRow } from './setting-rows.ts';
import { paragraph } from './sheet.ts';

/** A link to a page about the game and the player. A gamepad cannot use another page. */
export const pageLink = (page: LegalPage, label: MessageKey) => {
  const href = languageInfo().legalPaths[page];
  return createElement('a', 'link', { href, target: '_blank', rel: 'noopener', 'data-pad': 'no' }, t(label));
};

export function createAccountRows(session: Session, reopen: () => void): HTMLElement[] {
  const hasAccount = !!session.token;
  return [
    hasAccount
      ? wayRow('account.devices', 'account.devicesNote', 'account.open', () => deviceSheet(session, reopen))
      : paragraph('account.none'),
    subheading('settings.privacyHeading'),
    ...(isCounted()
      ? [switchRow('settings.usage', { isOn: isAllowed, set: answerConsent, note: 'settings.usageNote' })]
      : []),
    createElement('p', 'pages', {}, pageLink('privacy', 'account.privacy'), pageLink('terms', 'account.terms')),
    ...(hasAccount
      ? [
          subheading('account.eraseTitle'),
          wayRow('account.eraseEverything', 'account.eraseNote', 'account.erase', () => eraseSheet(session, reopen)),
        ]
      : []),
  ];
}
