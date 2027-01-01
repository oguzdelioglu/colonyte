// The note on the start screen that visits are counted, with a button that ends it. Both answers are one press away,
// and either is final until the player changes it in the settings.
import { onLanguageChange, t } from '../i18n/index.ts';
import { shell } from '../platform/shell.ts';
import { createElement } from '../ui/dom.ts';
import { pageLink } from '../ui/page-link.ts';
import { answerConsent, consent, isCounted, startAnalytics } from './analytics.ts';

export function askForConsent(parent: HTMLElement) {
  startAnalytics();
  if (!isCounted() || consent()) return;
  const bar = createElement('section', 'consent');
  const question = shell ? 'menu.consentApp' : 'menu.consent';
  const answer = (isYes: boolean) => () => {
    answerConsent(isYes);
    bar.remove();
  };
  const fill = () => {
    bar.setAttribute('aria-label', t('settings.usage'));
    bar.replaceChildren(
      // the policy leads on to those of Google and PostHog
      createElement('p', '', {}, `${t(question)} ${t('menu.consentMore')} `, pageLink('privacy')),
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
