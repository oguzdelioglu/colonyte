import type { Language } from '../i18n/languages.ts';
import { en } from './locales/en.ts';
import { tr } from './locales/tr.ts';
import type { LegalMessages } from './types.ts';

/** They are kept apart from the texts of the game, so the game does not download them. */
export const LEGAL_LANGUAGES: Record<Language, LegalMessages> = { en, tr };
