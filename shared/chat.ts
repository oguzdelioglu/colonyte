// The chat: what server and page share. Everyone talks to all players, to the own side, to the party or to the family.
// News of the meadow stand between the messages; they come as names of what has happened, so that each page can word them.

export const CHANNELS = ['all', 'side', 'party', 'family'] as const;
export type Channel = (typeof CHANNELS)[number];

/** Characters of a message. */
export const MAX_CHAT_LENGTH = 160;
/** Messages and news that a page keeps. */
export const MAX_CHAT_LINES = 200;

/**
 * join, death (note: cause), title (note: its position), leader: about a player.
 * champion (note: who was the best of last week). year (note: number of the year that is over).
 * event, won, lost (note: kind of the event), season (note: its number), colony (note: what), nest (note: what, and the
 * number of its storeys): about the meadow.
 */
export type NewsKind =
  'join' | 'death' | 'title' | 'leader' | 'champion' | 'year' | 'event' | 'won' | 'lost' | 'season' | 'colony' | 'nest';

export interface ChatLine {
  /** Number of the line. */
  n: number;
  /** ms since 1970 */
  at: number;
  ch: Channel | 'news';
  /** The player who writes or whom the news is about; '' for the meadow itself. */
  name: string;
  /** See `Kind`; -1: nobody. */
  kind: number;
  /** Names the player in requests, see shared/friends.ts. */
  key: string;
  /** The being in the world. */
  id: number;
  /** Place in the ranking of the week, when the player is among the best hundred. */
  place?: number;
  /** Written by the player who reads it. */
  me?: 1;
  /** The message. */
  m?: string;
  what?: NewsKind;
  note?: string;
}

/**
 * Why a message was not sent. alone: the player has no party. single: it has no family, or is alone in it. rules: the
 * player has not accepted the rules yet, see chat-rules.ts.
 */
export type ChatRefusal = 'slow' | 'repeat' | 'link' | 'muted' | 'alone' | 'single' | 'rules';
