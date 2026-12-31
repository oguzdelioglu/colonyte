// Where a connection comes from, as far as the headers tell: kind of device and country. For the admin page.
import type { IncomingHttpHeaders } from 'node:http';

export interface Origin {
  device: string;
  /** two letters, or '' */
  country: string;
}
export const UNKNOWN_ORIGIN: Origin = { device: '', country: '' };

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
  [/Edg/, 'Edge'],
  [/OPR|OPX|Opera/, 'Opera'],
  [/SamsungBrowser/, 'Samsung'],
  [/Firefox|FxiOS/, 'Firefox'],
  [/Chrome|CriOS/, 'Chrome'],
  [/Safari/, 'Safari'],
];
const nameIn = (agent: string, list: readonly [RegExp, string][]) => list.find(([pattern]) => pattern.test(agent))?.[1];

export function originOf(headers: IncomingHttpHeaders): Origin {
  const agent = String(headers['user-agent'] ?? '');
  // set by Cloudflare. XX and T1 are not countries
  const country = String(headers['cf-ipcountry'] ?? '').toUpperCase();
  return {
    device: [nameIn(agent, SYSTEMS), nameIn(agent, BROWSERS)].filter(Boolean).join(' · '),
    country: /^[A-Z]{2}$/.test(country) && country !== 'XX' ? country : '',
  };
}
