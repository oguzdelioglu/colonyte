// Rough names of browser, system and device for the reports.

/** The first match wins: most browsers also carry the names of others. */
const BROWSERS: [name: string, mark: RegExp][] = [
  ['Microsoft Edge', /Edg/],
  ['Opera', /OPR|OPT\//],
  ['Samsung Internet', /SamsungBrowser/],
  ['Firefox', /Firefox|FxiOS/],
  ['Chrome', /Chrome|CriOS/],
  ['Safari', /Safari/],
];
const SYSTEMS: [name: string, mark: RegExp][] = [
  ['iOS', /iPhone|iPad|iPod/],
  ['Android', /Android/],
  ['Windows', /Windows/],
  ['Mac OS X', /Mac OS X/],
  ['Chrome OS', /CrOS/],
  ['Linux', /Linux/],
];
/** Shorter side of a phone in CSS pixels. */
const MAX_PHONE_SIDE = 600;

const firstMatch = (list: [string, RegExp][], userAgent: string) =>
  list.find(([, mark]) => mark.test(userAgent))?.[0] ?? 'Other';

export const browserName = (userAgent: string) => firstMatch(BROWSERS, userAgent);
export const systemName = (userAgent: string) => firstMatch(SYSTEMS, userAgent);

export function deviceType() {
  if (!matchMedia('(pointer:coarse)').matches) return 'Desktop';
  return Math.min(screen.width, screen.height) < MAX_PHONE_SIDE ? 'Mobile' : 'Tablet';
}
