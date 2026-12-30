import type { Language } from '../i18n/languages.ts';
import { en } from './locales/en.ts';
import { tr } from './locales/tr.ts';
import type { GuideMessages } from './types.ts';

/** Guide texts of every language. They are kept apart from the game texts, so the game does not download them. */
export const GUIDE_LANGUAGES: Record<Language, GuideMessages> = { en, tr };
