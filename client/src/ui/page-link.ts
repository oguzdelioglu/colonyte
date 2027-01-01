// Links to the pages about the law, see client/src/legal/. They open beside the game, so nobody leaves it by accident.
import { languageInfo, type MessageKey, t } from '../i18n/index.ts';
import type { LegalPage } from '../i18n/languages.ts';
import { createElement } from './dom.ts';

const LABELS: Record<Exclude<LegalPage, 'erase'>, MessageKey> = { privacy: 'account.privacy', terms: 'account.terms' };

/** In the language of the game. A gamepad cannot use another page, so it passes over the link. */
export const pageLink = (page: keyof typeof LABELS, label = LABELS[page]) => {
  const href = languageInfo().legalPaths[page];
  return createElement('a', 'link', { href, target: '_blank', rel: 'noopener', 'data-pad': 'no' }, t(label));
};
