// What the admin page and the server tell each other. The page gets everything once per second.
import type { BotSettings } from './bots.ts';

/** Somebody who is connected right now. */
export interface AdminPerson {
  /** number of the connection */
  id: number;
  /** menu: looks at the start screen. card: looks at the life card. */
  state: 'menu' | 'playing' | 'card';
  /** names the account in bans; '' in the menu */
  key: string;
  name: string;
  /** see `Kind` */
  kind: number;
  /** in bee days */
  age: number;
  hp: number;
  energy: number;
  x: number;
  z: number;
  inside: boolean;
  /** see `Mode` */
  mode: number;
  /** finished lives */
  lives: number;
  /** points of all time */
  points: number;
  /** seconds since the player last did something */
  idle: number;
  /** round trip time, ms */
  ping: number;
  /** ms since 1970 */
  since: number;
  lang: string;
  /** two letters, or '' when unknown */
  country: string;
  device: string;
  /** Beginning of the address: enough to recognise a network, not enough to find a person. */
  network: string;
  /** The same for everyone who shares a network. */
  networkKey: string;
}

/** A being without a player, for the map: kind, x, z, 1 inside a nest or hive, 1 with a name. */
export type AdminDot = [kind: number, x: number, z: number, inside: 0 | 1, named: 0 | 1];

export interface AdminServerState {
  tickAverage: number;
  tickSlow: number;
  memory: number;
  uptime: number;
  season: number;
  day: number;
  weather: string;
  honey: number;
  /** players the server can carry */
  room: number;
  accounts: number;
}

export type JournalKind =
  'visit' | 'join' | 'leave' | 'gone' | 'death' | 'refused' | 'kick' | 'ban' | 'unban' | 'login';
export interface JournalEntry {
  n: number;
  /** ms since 1970 */
  at: number;
  what: JournalKind;
  name: string;
  /** see `Kind`; -1: nobody in the game */
  kind: number;
  country: string;
  device: string;
  note: string;
}

export interface Ban {
  id: number;
  name: string;
  reason: string;
  /** ms since 1970 */
  at: number;
  /** ms since 1970; 0: for good */
  until: number;
  hasPlayer: boolean;
  hasNetwork: boolean;
}

/** An account from the database, also of somebody who is away. */
export interface AdminAccount {
  key: string;
  name: string;
  points: number;
  lives: number;
  /** ms since 1970 */
  seen: number;
  online: boolean;
  banned: boolean;
}

/** One sample per minute. */
export type HistorySample = [at: number, players: number, visitors: number];

export interface AdminState {
  now: number;
  people: AdminPerson[];
  dots: AdminDot[];
  bots: { bees: number; hornets: number; settings: BotSettings };
  server: AdminServerState;
}

export type AdminMessage =
  | ({ t: 'state' } & AdminState)
  | { t: 'journal'; list: JournalEntry[] }
  | { t: 'news'; entry: JournalEntry }
  | { t: 'history'; list: HistorySample[] }
  | { t: 'bans'; list: Ban[] }
  | { t: 'accounts'; q: string; list: AdminAccount[] }
  | { t: 'done'; what: 'kick' | 'ban' | 'unban' | 'bots'; ok: boolean };

export type AdminCommand =
  | { t: 'kick'; id: number }
  /** `id`: a connection, `key`: an account. Only for a connection the network can be banned as well. hours 0: for good */
  | { t: 'ban'; id?: number; key?: string; network: boolean; hours: number; reason: string }
  | { t: 'unban'; id: number }
  | { t: 'accounts'; q: string }
  | { t: 'bots'; settings: BotSettings };

export const MAX_BAN_HOURS = 24 * 365;
export const MAX_REASON_LENGTH = 120;
export const MIN_PASSWORD_LENGTH = 12;
