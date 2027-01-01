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
