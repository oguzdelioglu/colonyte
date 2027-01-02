// Everything the pages about the law say in one language: their own texts, those of the game, and numbers that come from
// the code, so that the pages cannot say anything else than what happens.
import { MAX_CHAT_LINES } from '../../../../shared/chat.ts';
import { chatAge } from '../../../../shared/chat-rules.ts';
import { CODE_MINUTES, LOGIN_AGE, LOGIN_COOKIE } from '../../../../shared/login.ts';
import { KEYS_COOKIE } from '../../../../shared/people.ts';
import { BOARD_SIZE } from '../../../../shared/ranking.ts';
import { REPORT_HOURS } from '../../../../shared/reports.ts';
import {
  ACCOUNT_DAYS,
  BACKUP_DAYS,
  BACKUP_HOURS,
  CHAT_HOURS,
  COOKIE_DAYS,
  ERASED_DAYS,
  FAREWELL_DAYS,
  JOURNAL_HOURS,
  MAIL_DAYS,
  REPORT_DAYS,
  VISIT_DAYS,
} from '../../../../shared/retention.ts';
import { findMessage, formatMessage } from '../../i18n/format.ts';
import { LANGUAGES, type Language } from '../../i18n/languages.ts';
import type { Message, MessageKey, MessageValues } from '../../i18n/types.ts';
import { LEGAL_LANGUAGES } from '../languages.ts';

const FACTS = {
  age: chatAge(''),
  accountDays: ACCOUNT_DAYS,
  backupDays: BACKUP_DAYS,
  backupHours: BACKUP_HOURS,
  board: BOARD_SIZE,
  chatHours: CHAT_HOURS,
  chatMessages: MAX_CHAT_LINES,
  cookie: `<code>${KEYS_COOKIE}</code>`,
  cookieDays: COOKIE_DAYS,
  erasedDays: ERASED_DAYS,
  farewellDays: FAREWELL_DAYS,
  loginAge: LOGIN_AGE,
  loginCookie: `<code>${LOGIN_COOKIE}</code>`,
  loginMinutes: CODE_MINUTES,
  mailDays: MAIL_DAYS,
  journalHours: JOURNAL_HOURS,
  reportDays: REPORT_DAYS,
  reportHours: REPORT_HOURS,
  visitDays: VISIT_DAYS,
};

export function createText(language: Language) {
  const info = LANGUAGES[language];
  const days = new Intl.DateTimeFormat(info.locale, { dateStyle: 'long', timeZone: 'UTC' });
  const regions = new Intl.DisplayNames(info.locale, { type: 'region' });
  return {
    language,
    /** The texts as they are written. */
    legal: LEGAL_LANGUAGES[language],
    /** A text with its numbers. */
    fill: (message: Message, values?: MessageValues) => formatMessage(info, message, { ...FACTS, ...values }),
    /** A text of the game. */
    t: (name: MessageKey, values?: MessageValues) => formatMessage(info, findMessage(info.messages, name), values),
    date: (day: string) => days.format(new Date(day)),
    /** The names of countries in the order of the alphabet. codes: two letters each. */
    countries: (codes: readonly string[]) =>
      codes
        .map((code) => regions.of(code) ?? code)
        .sort((one, other) => one.localeCompare(other, info.locale))
        .join(', '),
  };
}
export type LegalText = ReturnType<typeof createText>;
