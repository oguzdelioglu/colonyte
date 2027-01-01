import { en } from './locales/en/index.ts';
import { tr } from './locales/tr/index.ts';
import type { Messages } from './types.ts';

export type LegalPage = 'privacy' | 'terms' | 'erase';

export interface LanguageInfo {
  /** Name of the language in that language, for the language switch. */
  readonly name: string;
  /** BCP 47 tag for numbers, dates and upper or lower case. */
  readonly locale: string;
  /** Address of the game guide in this language. */
  readonly guidePath: string;
  /** Addresses of the pages about the law, see client/src/legal/. */
  readonly legalPaths: Readonly<Record<LegalPage, string>>;
  /** The rows of letters of the keyboard for players with a gamepad. */
  readonly letters: readonly string[];
  readonly messages: Messages;
}

/**
 * Every language of the game. To add one, copy the folder `locales/en`, translate it, and add a line here
 * and in `guide/languages.ts`. The first language is the source and the fallback.
 */
export const LANGUAGES = {
  en: {
    name: 'English',
    locale: 'en-GB',
    guidePath: '/guide/',
    legalPaths: { privacy: '/privacy/', terms: '/terms/', erase: '/delete-account/' },
    letters: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
    messages: en,
  },
  tr: {
    name: 'Türkçe',
    locale: 'tr-TR',
    guidePath: '/rehber/',
    legalPaths: { privacy: '/gizlilik/', terms: '/kosullar/', erase: '/hesap-silme/' },
    letters: ['qwertyuıopğü', 'asdfghjklşi', 'zxcvbnmöç'],
    messages: tr,
  },
} as const satisfies Record<string, LanguageInfo>;

export type Language = keyof typeof LANGUAGES;
export const LANGUAGE_CODES = Object.keys(LANGUAGES) as Language[];
export const DEFAULT_LANGUAGE: Language = 'en';

export const isLanguage = (code: string): code is Language => code in LANGUAGES;

/** First language of the list that the game speaks. 'tr-TR' matches 'tr'. */
export function matchLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const code = tag.toLowerCase().split('-')[0]!;
    if (isLanguage(code)) return code;
  }
  return DEFAULT_LANGUAGE;
}
