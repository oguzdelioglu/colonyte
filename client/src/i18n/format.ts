import type { LanguageInfo } from './languages.ts';
import type { Message, MessageValues } from './types.ts';

type Locale = Pick<LanguageInfo, 'locale'>;

const numberFormats = new Map<string, Intl.NumberFormat>();
const pluralRules = new Map<string, Intl.PluralRules>();

function cached<T>(cache: Map<string, T>, key: string, create: () => T): T {
  const known = cache.get(key);
  if (known) return known;
  const value = create();
  cache.set(key, value);
  return value;
}

/** Writes a number with a fixed number of decimals. */
export function formatNumber({ locale }: Locale, value: number, decimals = 0): string {
  const options = { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
  return cached(numberFormats, `${locale}/${decimals}`, () => new Intl.NumberFormat(locale, options)).format(value);
}

/** Writes a number with at most this many decimals: 4, 4.2. */
export function formatShortNumber({ locale }: Locale, value: number, decimals = 0): string {
  const options = { maximumFractionDigits: decimals };
  return cached(numberFormats, `${locale}/<${decimals}`, () => new Intl.NumberFormat(locale, options)).format(value);
}

/** Writes 0.4 as '40%' or '%40', with at most this many decimals. */
export function formatPercent({ locale }: Locale, share: number, decimals = 0): string {
  const options = { style: 'percent', maximumFractionDigits: decimals } as const;
  return cached(numberFormats, `${locale}/%${decimals}`, () => new Intl.NumberFormat(locale, options)).format(share);
}

const MINUTE_S = 60;
const HOUR_S = 60 * MINUTE_S;
const DAY_S = 24 * HOUR_S;
/** Each unit with the seconds from which it is used: 90 minutes are still minutes. */
const TIME_UNITS: readonly [Intl.RelativeTimeFormatUnit, number, number][] = [
  ['month', 30 * DAY_S, 60 * DAY_S],
  ['week', 7 * DAY_S, 14 * DAY_S],
  ['day', DAY_S, DAY_S],
  ['hour', HOUR_S, 2 * HOUR_S],
  ['minute', MINUTE_S, 0],
];

/** Writes how long ago something was: 5 minutes ago, yesterday, 3 weeks ago. */
export function formatTimeAgo({ locale }: Locale, seconds: number): string {
  const [unit, size] = TIME_UNITS.find(([, , from]) => seconds >= from) ?? TIME_UNITS.at(-1)!;
  const count = Math.max(1, Math.floor(seconds / size));
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-count, unit);
}

/** Picks the plural form for {n}. */
function chooseForm({ locale }: Locale, message: Message, values?: MessageValues): string {
  if (typeof message === 'string') return message;
  const count = Number(values?.n ?? 0);
  const rule = cached(pluralRules, locale, () => new Intl.PluralRules(locale)).select(count);
  return message[rule] ?? message.other;
}

/** Fills the placeholders of a message. Unknown ones stay, so that `{use}` can become a key later. */
export function formatMessage(language: Locale, message: Message, values?: MessageValues): string {
  const text = chooseForm(language, message, values);
  if (!values) return text;
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    if (value === undefined) return placeholder;
    return typeof value === 'number' ? formatNumber(language, value) : value;
  });
}

/** Finds a message by its path, for example 'menu.play'. */
export function findMessage(texts: object, key: string): Message {
  const [area, name] = key.split('.') as [string, string];
  return (texts as Record<string, Record<string, Message>>)[area]![name]!;
}
