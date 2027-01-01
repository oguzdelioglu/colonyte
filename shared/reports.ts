// What players report, and what becomes of it: a message of the chat, or the name of a player or of a family. Every report
// waits on the admin page until somebody has looked at it.

/** A report should be settled within so many hours. */
export const REPORT_HOURS = 24;
/** So many days after that it is deleted, together with the message that it is about. */
export const REPORT_DAYS = 30;

export type ReportKind = 'message' | 'name' | 'family';
/**
 * What the admin can decide. fine: nothing is wrong with it. withdrawn: the message is taken back. muted: this too, and the
 * player cannot write for a day. renamed: the name is taken away.
 */
export type Decision = 'fine' | 'withdrawn' | 'muted' | 'renamed';
/** Something else that was done can settle a report too. banned: the player. gone: there is no such family any more. */
export type Verdict = Decision | 'banned' | 'gone';

export const DECISIONS: Readonly<Record<ReportKind, readonly Decision[]>> = {
  message: ['fine', 'withdrawn', 'muted'],
  name: ['fine', 'renamed'],
  family: ['fine', 'renamed'],
};
