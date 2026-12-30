import type { KeyOf, Translated } from '../i18n/types.ts';
import type { en } from './locales/en.ts';

/** The full set of guide texts. A language that misses a key does not compile. */
export type GuideMessages = Translated<typeof en>;
export type GuideKey = KeyOf<GuideMessages>;
