// How long the server keeps what tells of a person. The privacy policy shows these numbers, so they cannot drift apart.

/** What is written in the chat, only in memory. */
export const CHAT_HOURS = 12;
/** What has just happened, for the admin page, only in memory. */
export const JOURNAL_HOURS = 24;
/** Each visit, with the address and the kind of device (days). */
export const VISIT_DAYS = 30;
/** A report after it was settled, with the message that it is about (days). */
export const REPORT_DAYS = 30;
/** An account without points or a finished life, after the last visit (days). */
export const ACCOUNT_DAYS = 180;
/** The copies of the database: how often there is a new one, and how long each stays. */
export const BACKUP_HOURS = 6;
export const BACKUP_DAYS = 7;
/** The numbers of deleted accounts, so that no copy brings one of them back (days). */
export const ERASED_DAYS = 30;
/** What ends a login at Apple, after the login is gone, until Apple knows of it (days). */
export const FAREWELL_DAYS = 7;
/** An e-mail with a code, at the service that sends it (days). That is a rule of the service, not of ours. */
export const MAIL_DAYS = 30;
/** The cookie with the keys, after the last visit (days). No browser keeps one for longer. */
export const COOKIE_DAYS = 400;
