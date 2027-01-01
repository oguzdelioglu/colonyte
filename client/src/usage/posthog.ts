// PostHog: the milestones go to our own server, which passes them on (server/usage.ts). The script of PostHog is not
// used, because that would also bring screen recordings, surveys and automatic tracking into the game. No profiles of
// persons are made.
import { load, save } from '../ui/storage.ts';
import { countedAddress, countedReferrer } from './address.ts';
import type { Counter } from './analytics.ts';
import { browserName, deviceType, systemName } from './device.ts';
import { timeOrderedId } from './time-ordered-id.ts';

const MILESTONE_URL = '/api/milestone';
/** The random number of this browser, stored until the player ends the counting. */
const VISITOR_KEY = 'visitor';

let visitor = '';
let context: object = {};

function send(name: string, values: object) {
  const event = {
    event: name,
    distinct_id: visitor,
    timestamp: new Date().toISOString(),
    properties: { ...context, ...values },
  };
  const headers = { 'content-type': 'application/json' };
  // keepalive lets the request finish on a closed page
  void fetch(MILESTONE_URL, { method: 'POST', body: JSON.stringify(event), headers, keepalive: true }).catch(() => {
    // Offline: the game does not depend on it.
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

  // nothing is sent by itself
  pause() {},

  stop() {
    save(VISITOR_KEY, '');
  },

  count: send,
};
