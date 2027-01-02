// What the admin page and the server tell each other. The page gets everything once per second.
import type { Tale } from './adventures.ts';
import type { BotSettings } from './bots.ts';
import type { Channel } from './chat.ts';
import type { Job } from './constants.ts';
import type { Seal } from './family.ts';
import type { Inviters } from './friends.ts';
import type { LoginNote } from './login.ts';
import type { Deed } from './ranking.ts';
import type { Decision, ReportKind, Verdict } from './reports.ts';

/** How somebody has found the game. See shared/sources.ts. */
export interface AdminArrival {
  /** a platform, 'invite', 'web', 'direct', or '' when it is not known */
  source: string;
  /** the page before, or '' */
  referrer: string;
  campaign: string;
  /** through the link of a friend */
  invited: boolean;
}

/** Somebody who is connected right now. */
export interface AdminPerson extends AdminArrival {
  /** number of the connection */
  id: number;
  /** menu: looks at the start screen. card: looks at the life card. */
  state: 'menu' | 'playing' | 'card';
  /** names the account; '' for somebody at the start screen who has never played */
  key: string;
  name: string;
  /** see `Kind` */
  kind: number;
  /** in bee days */
  age: number;
  hp: number;
  energy: number;
  /** body temperature in degrees */
  heat: number;
  x: number;
  z: number;
  inside: boolean;
  /** see `Mode` */
  mode: number;
  task: AdminTask | null;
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
  ip: string;
  /** The same for everyone who shares a network. */
  networkKey: string;
  /** The same for everyone who sits at one screen; '' for whoever sits there alone. */
  screenKey: string;
}

/** What a player is asked to do. See the duties of the server; `zone` as in ZONE_KEYS. */
export interface AdminTask {
  k: string;
  step: number;
  zone?: number;
  n: number;
  goal: number;
  /** The task is the chapter of an adventure for two. */
  tale?: Tale;
  /** The accounts of the others who do it together with the player. */
  with: string[];
  /** The player only keeps somebody company: name and lesson of what that one does. */
  their?: [name: string, step: number];
}

/** Players who have agreed to play together. */
export interface AdminParty {
  /** the same as long as the party exists */
  id: string;
  /** ms since 1970 */
  since: number;
  /** They have their tasks in common. */
  shares: boolean;
  /** The first one leads. */
  members: AdminMember[];
}
export interface AdminMember {
  /** the account */
  key: string;
  name: string;
  /** seconds without a connection; 0: is here */
  away: number;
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
  /** accounts that somebody can open with a login */
  signedIn: number;
  /** e-mails with a code that went out today; null: this server sends none */
  mails: number | null;
}

export type JournalKind =
  | 'visit'
  | 'join'
  | 'leave'
  | 'gone'
  | 'death'
  | 'refused'
  | 'kick'
  | 'ban'
  | 'unban'
  | 'mute'
  | 'unmute'
  | 'login'
  /** An account was deleted. Nobody knows whose. */
  | 'erased'
  /** The note is the name that was reported, or that of the player who has written the message. */
  | `${ReportKind}Reported`
  /** The note is the name of the family. */
  | 'familyFounded'
  | 'familyRenamed'
  | 'familyDissolved';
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
  ip: string;
  /** the account, or '' */
  key: string;
  note: string;
  source: string;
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
export interface AdminAccount extends AdminArrival {
  key: string;
  name: string;
  /** what the player is or was last, see `Kind` */
  kind: number;
  points: number;
  lives: number;
  /** ms since 1970 */
  seen: number;
  /** in the game or at the start screen */
  online: boolean;
  banned: boolean;
  /** Of the last visit. All four are '' when there was none in the last VISIT_DAYS days. */
  ip: string;
  country: string;
  device: string;
  lang: string;
}

export const ACCOUNT_STATUSES = ['all', 'online', 'offline', 'banned'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];
export const ACCOUNT_SORTS = ['seen', 'points'] as const;
export type AccountSort = (typeof ACCOUNT_SORTS)[number];

export interface AccountQuery {
  /** a part of the name, or the beginning of an address */
  q: string;
  status: AccountStatus;
  /** see `Kind`; -1: every kind */
  kind: number;
  /** two letters, or '' for every country */
  country: string;
  /** a source, or 'any' */
  source: string;
  sort: AccountSort;
  limit: number;
}
export const MAX_ACCOUNTS_SHOWN = 500;

/** A stored life, or the one that is being lived. */
export interface AdminLife {
  /** in bee days */
  age: number;
  /** percent */
  hp: number;
  energy: number;
  /** mastery, 0..5 */
  levels: Record<Job, number>;
  perks: string[];
  trait: string;
  /** ms since 1970; 0: not known */
  born: number;
  /** metres */
  flown: number;
}

export interface AdminVisit extends AdminArrival {
  /** ms since 1970 */
  start: number;
  until: number;
  ip: string;
  country: string;
  device: string;
  kind: number;
}

/** Everything that is known about an account. */
export interface AdminAccountDetail {
  account: AdminAccount;
  /** how the player found the game the very first time, with the moment in ms; null: from before this was noted */
  first: (AdminArrival & { at: number }) | null;
  bee: AdminLife | null;
  hornet: AdminLife | null;
  /** the greatest age reached, in bee days */
  best: number;
  /** level of the lineage */
  lineage: number;
  /** entries in the notebook */
  entries: number;
  weekPoints: number;
  /** place in the ranking of all time and of the week; 0: none yet */
  place: number;
  weekPlace: number;
  deeds: Partial<Record<Deed, number>>;
  friends: string[];
  /** the others in the party, and how strong the bond with each of them is, 0..5 */
  party: { key: string; name: string; step: number }[];
  /** name and level of the family; null: has none */
  family: { name: string; level: number } | null;
  /** those with whom the player has a bond, the strongest first; `step` 1..5 */
  bonds: { key: string; name: string; step: number }[];
  inviters: Inviters;
  /** how the player signs in, without who it is there */
  logins: LoginNote[];
  /** the last ones, newest first */
  visits: AdminVisit[];
  /** in the last VISIT_DAYS days */
  visitCount: number;
  playSeconds: number;
  /** other accounts that came from the same address */
  neighbours: { key: string; name: string }[];
  ban: Ban | null;
  /** until when the player cannot write in the chat, ms since 1970; 0: can write */
  muted: number;
}

export const MAX_FAMILIES_SHOWN = 100;

/** A family with its members. */
export interface AdminFamily extends Seal {
  id: number;
  name: string;
  level: number;
  /** of all time and of this week */
  points: number;
  weekPoints: number;
  /** ms since 1970 */
  founded: number;
  /** players who have reported the name */
  reports: number;
  /** because of that the others no longer see the name in the ranking */
  isHidden: boolean;
  /** the head of the family first */
  members: { key: string; name: string; kind: number; here: boolean }[];
}

/** What one source has brought in the last VISIT_DAYS days. */
export interface AdminSource {
  source: string;
  players: number;
  visits: number;
  /** players who found the game this way the very first time */
  firsts: number;
  /** played altogether */
  seconds: number;
  /** the pages that led here most often */
  pages: { address: string; players: number }[];
}

/** A message of the chat. */
export interface AdminChatLine {
  /** number of the line; a line that is sent again has been reported */
  n: number;
  /** ms since 1970 */
  at: number;
  channel: Channel;
  name: string;
  /** see `Kind` */
  kind: number;
  /** the account */
  key: string;
  text: string;
  /** players who have reported it */
  reports: number;
}

/** Something that players have reported. */
export interface AdminReport {
  id: number;
  kind: ReportKind;
  /** the account; '' for a family */
  key: string;
  /** of the player or the family, at the moment of the report */
  name: string;
  /** the name of today */
  nameNow: string;
  /** Only for a message. */
  text: string;
  channel: Channel | '';
  /** players who have reported it */
  reports: number;
  /** of the first report, ms since 1970 */
  at: number;
  /** ms since 1970; 0: nobody has looked at it yet */
  closed: number;
  verdict: Verdict | '';
}
export const MAX_REPORTS_SHOWN = 100;

/** One sample per minute. */
export type HistorySample = [at: number, players: number, visitors: number];

export interface AdminState {
  now: number;
  people: AdminPerson[];
  parties: AdminParty[];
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
  | { t: 'chat'; list: AdminChatLine[] }
  | { t: 'said'; line: AdminChatLine }
  /** Those with reports first; `count`: how many there are altogether. */
  | { t: 'families'; list: AdminFamily[]; count: number }
  /** Those that wait, the oldest first, and how many there are altogether; and the latest ones that are settled. */
  | { t: 'reports'; waiting: AdminReport[]; count: number; settled: AdminReport[] }
  | {
      t: 'accounts';
      query: AccountQuery;
      list: AdminAccount[];
      /** hits for every status */
      counts: Record<AccountStatus, number>;
      /** hits for every kind, by the number of the kind */
      kinds: number[];
      /** all countries to choose from */
      countries: string[];
      /** what every source has brought, whatever the filters are */
      sources: AdminSource[];
    }
  | { t: 'account'; key: string; detail: AdminAccountDetail | null }
  | { t: 'done'; what: AdminDeed; ok: boolean };

export type AdminDeed =
  'kick' | 'ban' | 'unban' | 'bots' | 'mute' | 'unmute' | 'settle' | 'takename' | 'rename' | 'dissolve' | 'erase';

export type AdminCommand =
  | { t: 'kick'; id: number }
  /** `id`: a connection, `key`: an account. `network`: also the address, for an account the last one. hours 0: for good */
  | { t: 'ban'; id?: number; key?: string; network: boolean; hours: number; reason: string }
  | { t: 'unban'; id: number }
  /** Keeps an account from writing in the chat for so many hours; 0 lifts it. */
  | { t: 'mute'; key: string; hours: number }
  /** What becomes of something that was reported. */
  | { t: 'settle'; id: number; decision: Decision }
  /** The player is called Bee from now on, and cannot have the present name again. */
  | { t: 'takename'; key: string }
  /** Gives a family another name. With the same name only the reports are taken back. */
  | { t: 'rename'; id: number; name: string }
  | { t: 'dissolve'; id: number }
  /** Deletes an account for good, for a player who has asked for it and cannot do it alone. */
  | { t: 'erase'; key: string }
  | { t: 'accounts'; query: AccountQuery }
  | { t: 'account'; key: string }
  | { t: 'bots'; settings: BotSettings };

export const MAX_BAN_HOURS = 24 * 365;
export const MAX_REASON_LENGTH = 120;
export const MIN_PASSWORD_LENGTH = 12;
