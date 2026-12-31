// PostHog: sends the milestones straight to its capture API. Its own script is not used, because that would also bring
// screen recordings, surveys and automatic tracking into the game. The project is shared with another site, so every
// event carries the prefix of the game, and no profiles of persons are made.
import { load, save } from '../ui/storage.ts';
import { countedAddress, countedReferrer } from './address.ts';
import type { Counter } from './analytics.ts';
import { browserName, deviceType, systemName } from './device.ts';
import { timeOrderedId } from './time-ordered-id.ts';

const CAPTURE_URL = 'https://us.i.posthog.com/i/v0/e/';
/** This key can only send events. It is meant to be public. */
const PROJECT_KEY = 'phc_piuhzNCsJe42DHMVYU2aff3jUbyoWHBewkhECnsjXZBs';
const PREFIX = 'colonyte_';
/** The random number of this browser, stored after the player has allowed the counting. */
const VISITOR_KEY = 'visitor';

let visitor = '';
let context: object = {};

function send(name: string, values: object) {
  const event = {
    api_key: PROJECT_KEY,
    event: PREFIX + name,
    distinct_id: visitor,
    timestamp: new Date().toISOString(),
    properties: { ...context, ...values },
  };
  // as plain text the browser needs no extra request to ask for permission; keepalive lets it finish on a closed page
  const headers = { 'content-type': 'text/plain' };
  void fetch(CAPTURE_URL, { method: 'POST', body: JSON.stringify(event), headers, keepalive: true }).catch(() => {
    // Blocked or offline: the game does not depend on it.
  });
}

/** What every event says about the visit. */
function describeVisit(isReturning: boolean) {
  const url = new URL(countedAddress(location.href));
  const referrer = countedReferrer();
  return {
    $process_person_profile: false,
    $session_id: timeOrderedId(),
    $current_url: url.href,
    $host: url.host,
    $pathname: url.pathname,
    $referrer: referrer || '$direct',
    $referring_domain: referrer ? new URL(referrer).host : '$direct',
    $raw_user_agent: navigator.userAgent,
    $browser: browserName(navigator.userAgent),
    $os: systemName(navigator.userAgent),
    $device_type: deviceType(),
    $browser_language: navigator.language,
    $screen_width: screen.width,
    $screen_height: screen.height,
    ...Object.fromEntries(url.searchParams),
    game_language: document.documentElement.lang,
    is_returning: isReturning,
  };
}

export const posthog: Counter = {
  start() {
    visitor = load(VISITOR_KEY);
    context = describeVisit(!!visitor);
    if (!visitor) {
      visitor = crypto.randomUUID();
      save(VISITOR_KEY, visitor);
    }
    send('visit', { page: location.pathname.includes('guide') ? 'guide' : 'game' });
  },

  stop() {
    save(VISITOR_KEY, '');
  },

  count: send,
};
