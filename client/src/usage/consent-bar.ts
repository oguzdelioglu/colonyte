// The note on the start screen that visits are counted, with a button that ends it. Both answers are one press away,
// and either is final until the player changes it in the settings.
import { onLanguageChange, t } from '../i18n/index.ts';
import { createElement } from '../ui/dom.ts';
import { answerConsent, consent, isCounted, startAnalytics } from './analytics.ts';

/** How the two services use the data. */
const POLICIES = {
  Google: 'https://policies.google.com/technologies/partner-sites',
  PostHog: 'https://posthog.com/privacy',
};

const policyLinks = () =>
  Object.entries(POLICIES).flatMap(([name, href]) => [
    ' ',
    createElement('a', '', { href, target: '_blank', rel: 'noopener', 'data-pad': 'no' }, name),
  ]);

export function askForConsent(parent: HTMLElement) {
  startAnalytics();
  if (!isCounted() || consent()) return;
  const bar = createElement('section', 'consent');
  const answer = (isYes: boolean) => () => {
    answerConsent(isYes);
    bar.remove();
  };
  const fill = () => {
    bar.setAttribute('aria-label', t('settings.usage'));
    bar.replaceChildren(
      createElement('p', '', {}, `${t('menu.consent')} ${t('menu.consentMore')}`, ...policyLinks()),
      createElement(
        'div',
        '',
        {},
        createElement('button', 'btn quiet', { type: 'button', onclick: answer(false) }, t('menu.consentNo')),
        createElement('button', 'btn quiet', { type: 'button', onclick: answer(true) }, t('menu.consentYes')),
      ),
    );
  };
  fill();
  onLanguageChange(fill);
  parent.append(bar);
}
