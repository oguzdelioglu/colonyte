// Google Analytics: loads the script of Google and hands the milestones over to it.
import { countedAddress, countedReferrer, SITE } from './address.ts';
import type { Counter } from './analytics.ts';

const MEASUREMENT_ID = 'G-DQP6LW365C';
const SCRIPT_URL = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

let isLoaded = false;

/** Google reads the arguments of a call from this list, so it has to be the `arguments` object itself. */
function gtag(..._values: unknown[]) {
  window.dataLayer ??= [];
  // biome-ignore lint/complexity/noArguments: the script of Google ignores plain arrays
  window.dataLayer.push(arguments);
}

/** Turns the switch of Google that stops all measuring of this page. */
const setDisabled = (isDisabled: boolean) => Object.assign(window, { [`ga-disable-${MEASUREMENT_ID}`]: isDisabled });

export const google: Counter = {
  start() {
    setDisabled(false);
    if (isLoaded) return;
    isLoaded = true;
    gtag('js', new Date());
    gtag('config', MEASUREMENT_ID, {
      page_location: countedAddress(location.href),
      page_referrer: countedReferrer(),
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = SCRIPT_URL;
    document.head.append(script);
  },

  pause: setDisabled,

  stop() {
    setDisabled(true);
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0]!.trim();
      if (!name.startsWith('_ga')) continue;
      // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing in older browsers
      for (const domain of ['', `;domain=.${SITE}`]) document.cookie = `${name}=;max-age=0;path=/${domain}`;
    }
  },

  count(name, values) {
    gtag('event', name, values);
  },
};
