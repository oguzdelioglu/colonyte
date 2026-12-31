// Where a connection comes from: kind of device and country, as far as the headers tell, and the page or platform that has
// led to the game, as our page tells it in the address of the connection. For the admin page.
import type { IncomingHttpHeaders } from 'node:http';
import { type Arrival, NO_ARRIVAL, type Source, sourceOf } from '../shared/sources.ts';

export interface Origin {
  device: string;
  /** two letters, or '' */
  country: string;
  /** The platform; '' when it is not known. */
  source: Source;
  /** the page before, without its query, or '' */
  referrer: string;
  /** what the address says about a campaign, or '' */
  campaign: string;
  /** came through the link of a friend */
  invited: boolean;
}
export const UNKNOWN_ORIGIN: Origin = {
  device: '',
  country: '',
  source: '',
  referrer: '',
  campaign: '',
  invited: false,
};

/** The first one that fits counts: many browsers also name others. */
const SYSTEMS: readonly [RegExp, string][] = [
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'Mac'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux'],
];
const BROWSERS: readonly [RegExp, string][] = [
  [/HeadlessChrome/, 'Headless'],
  // the browsers inside of other apps
  [/Instagram/, 'Instagram'],
  [/FBAN|FBAV|FB_IAB/, 'Facebook'],
  [/musical_ly|BytedanceWebview|TikTok|trill_/, 'TikTok'],
  [/Reddit\//, 'Reddit'],
  [/Twitter/, 'X'],
  [/LinkedInApp/, 'LinkedIn'],
  [/Snapchat/, 'Snapchat'],
  [/Pinterest/, 'Pinterest'],
  [/Edg/, 'Edge'],
  [/OPR|OPX|Opera/, 'Opera'],
  [/SamsungBrowser/, 'Samsung'],
  [/Firefox|FxiOS/, 'Firefox'],
  [/Chrome|CriOS/, 'Chrome'],
  [/Safari/, 'Safari'],
];
const nameIn = (agent: string, list: readonly [RegExp, string][]) => list.find(([pattern]) => pattern.test(agent))?.[1];

const MAX_REFERRER = 200;
const MAX_CAMPAIGN = 120;
// biome-ignore lint/suspicious/noControlCharactersInRegex: these are exactly what must not get through
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/g;

/** What the page tells, see client/src/usage/arrival.ts. Anybody can write anything here: it is only text. */
function readArrival(address: string): Arrival {
  const at = address.indexOf('?');
  if (at < 0) return NO_ARRIVAL;
  const query = new URLSearchParams(address.slice(at));
  const read = (name: string) => (query.get(name) ?? '').replace(CONTROL_CHARACTERS, '').slice(0, MAX_REFERRER).trim();
  const referrer = read('r').split(/[?#]/)[0]!;
  return {
    referrer: /^(https?|android-app):\/\//.test(referrer) ? referrer : '',
    campaign: [read('s'), read('m'), read('c')],
    mark: read('k'),
    isInvited: read('w') === '1',
  };
}

/** `address`: that of the connection. */
export function originOf(headers: IncomingHttpHeaders, address = ''): Origin {
  const agent = String(headers['user-agent'] ?? '');
  // set by Cloudflare. XX and T1 are not countries
  const country = String(headers['cf-ipcountry'] ?? '').toUpperCase();
  const arrival = readArrival(address);
  return {
    device: [nameIn(agent, SYSTEMS), nameIn(agent, BROWSERS)].filter(Boolean).join(' · '),
    country: /^[A-Z]{2}$/.test(country) && country !== 'XX' ? country : '',
    source: sourceOf(arrival, agent),
    referrer: arrival.referrer,
    campaign: arrival.campaign.filter(Boolean).join(' / ').slice(0, MAX_CAMPAIGN),
    invited: arrival.isInvited,
  };
}
