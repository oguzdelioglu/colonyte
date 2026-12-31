// Texts of the admin page. They are apart from those of the game, so that players do not load them.
import { findMessage, formatMessage } from '../i18n/format.ts';
import { language, languageInfo } from '../i18n/index.ts';
import type { Language } from '../i18n/languages.ts';
import type { KeyOf, MessageValues, Translated } from '../i18n/types.ts';
import { en } from './locales/en.ts';
import { tr } from './locales/tr.ts';

export type AdminTexts = Translated<typeof en>;
export type AdminKey = KeyOf<AdminTexts>;

const TEXTS: Record<Language, AdminTexts> = { en, tr };

export const text = (key: AdminKey, values?: MessageValues): string =>
  formatMessage(languageInfo(), findMessage(TEXTS[language()], key), values);

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A length of time, for example '3 h 20 min'. */
export function duration(seconds: number): string {
  if (seconds < MINUTE) return text('time.seconds', { n: Math.max(0, Math.round(seconds)) });
  if (seconds < HOUR) return text('time.minutes', { n: Math.floor(seconds / MINUTE) });
  if (seconds < DAY)
    return text('time.hours', { n: Math.floor(seconds / HOUR), m: Math.floor((seconds % HOUR) / MINUTE) });
  return text('time.days', { n: Math.floor(seconds / DAY), h: Math.floor((seconds % DAY) / HOUR) });
}

export const clock = (at: number) =>
  new Date(at).toLocaleTimeString(languageInfo().locale, { hour: '2-digit', minute: '2-digit' });

/** Name of a language, or '' when it is not known. */
export function languageName(code: string): string {
  if (!code) return '';
  return new Intl.DisplayNames([languageInfo().locale], { type: 'language' }).of(code) ?? code;
}

const FLAG_LETTERS_FROM = 0x1f1e6;
/** Flag and name of a country, or '' when it is not known. */
export function countryName(code: string): string {
  if (!code) return '';
  const flag = [...code].map((letter) => String.fromCodePoint(FLAG_LETTERS_FROM + letter.charCodeAt(0) - 65)).join('');
  try {
    return `${flag} ${new Intl.DisplayNames([languageInfo().locale], { type: 'region' }).of(code) ?? code}`;
  } catch {
    return `${flag} ${code}`;
  }
}
