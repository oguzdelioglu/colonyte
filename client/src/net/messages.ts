// The JSON messages of the server. Frequent data (snapshots, flowers, cells) is binary, see shared/protocol.ts.
// Every message also carries its name in the field `t`.

import type { Load, LoadEnd } from '../../../shared/actions.ts';
import type { SharedPage, Tale } from '../../../shared/adventures.ts';
import type { ChatLine, ChatRefusal } from '../../../shared/chat.ts';
import type { AgeGroup, ChatGate } from '../../../shared/chat-rules.ts';
import type {
  AwayNews,
  FamilyCandidate,
  FamilyHere,
  FamilyNews,
  FamilyNow,
  FamilyView,
  Seal,
} from '../../../shared/family.ts';
import type { FriendInfo, Inviters } from '../../../shared/friends.ts';
import type { FamilyGoal, GoalKind, GoalsView } from '../../../shared/goals.ts';
import type { SwarmStage } from '../../../shared/hollows.ts';
import type { JointEvent, JointNews, JointPart, JointTask, Possibilities } from '../../../shared/joint.ts';
import type { AlbumEntry, LineageView, Side, Tree } from '../../../shared/lineage.ts';
import type { LoginNote, LoginWay } from '../../../shared/login.ts';
import type { MatePlace, PartyCandidate, PartyMember, PartyNews, TeamNews } from '../../../shared/party.ts';
import type { KeyHolder } from '../../../shared/people.ts';
import type { MeadowPlaces } from '../../../shared/places.ts';
import type { Ranking } from '../../../shared/ranking.ts';
import type { RecordLine } from '../../../shared/records.ts';
import type { Outcome, YearOutcome } from '../../../shared/results.ts';
import type { SceneEvent, ScenePart } from '../../../shared/scenes.ts';

/** State of the colony, and of the players in the meadow. */
export interface Colony {
  pop: number;
  honey: number;
  nectar: number;
  pollen: number;
  brood: number;
  larva: number;
  dirty: number;
  clean: number;
  worn: number;
  built: number;
  temp: number;
  gate: number;
  gen: number;
  queen: number | boolean;
  /** 0..1: how well the queen is fed, how much the colony wants to swarm, how far the young queens have grown. */
  care: number;
  mood: number;
  heirs?: number;
  /** 0..1: how much snow lies in the entrance. */
  snow: number;
  bees: number;
  hornets: number;
  players: number;
  /** Juice of the larvae in the nest of the hornets, its storeys (0: there is none), and 0..1 of the next one. */
  nest: number;
  storey: number;
  growth: number;
  /** Beings in the game that are on the board of the week, with their places. */
  ranked: [id: number, place: number][];
}

/** The family of a player who has not joined yet. here: names of the members who are in the game. */
export interface PeekFamily extends Seal {
  name: string;
  level: number;
  here: string[];
  goal: FamilyGoal;
}

/** What the menu shows before the player joins. */
export interface Peek {
  me: {
    name: string;
    bee: { age: number; hp: number } | null;
    hornet: { age: number; hp: number } | null;
    lives: number;
    /** The lineage: its level, its points, and those for the tree that wait to be given on each side. */
    kin: number;
    pts: number;
    free: Record<Side, number>;
    /** What the player wears, see packStyle() in shared/lineage.ts. */
    style: number;
    /** The profile of a child. */
    child?: 1;
    family: PeekFamily | null;
    /** There is a login that opens this account. */
    signed?: 1;
  } | null;
  /** How one can sign in on this server. */
  ways?: LoginWay[];
  places: MeadowPlaces;
  players: number;
  now: number;
  col: Colony;
}

/** The finished life of a bee or a hornet. */
export interface Card {
  name: string;
  kind: number;
  cause: string;
  by: string;
  age: number;
  full: boolean;
  /** Points of the league from this life. */
  pts: number;
  gen: number;
  job: string;
  lv: number[];
  flowers: number;
  nectar: number;
  pollen: number;
  fed: number;
  clean: number;
  built: number;
  honey: number;
  dances: number;
  rescues: number;
  balls: number;
  prey: number;
  km: number;
  trait: string;
  /** Abilities gained during the life. */
  perks?: string[];
  /** Number of animals hunted down. */
  hunts?: number;
  life: number;
  date: number;
  /** What the player wore, see packStyle() in shared/lineage.ts. Cards from before the lineage have none. */
  style?: number;
  /** Comparison with the best results of all lives before. */
  rec?: RecordLine[];
}

/** The player has entered a body. */
export interface Welcome {
  id: number;
  token: string;
  inv: string;
  protocol: number;
  digest: number | string;
  now: number;
  kind: number;
  yaw: number;
  lives: number;
  /** The profile of a child. */
  child?: 1;
  /** How the player likes to play, as another device has sent it at this time. */
  settings?: { at: number; v: unknown };
  /** The logins that open this account, if there are any. */
  logins?: LoginNote[];
}

/** The current task of the player. */
export interface Duty {
  k: string;
  n: number;
  goal: number;
  job: string;
  step: number;
  /** [x, y, z, radius] */
  at?: [number, number, number, number];
  zone?: number;
  /** Number of the course of a race. */
  course?: number;
  seen?: number[];
  who?: number;
  ttl?: number;
  risk?: 1 | 2 | 3;
  /** A task for two: id and name of the other one. */
  mate?: number;
  by?: string;
  /** A task for two, or a livelier one: what the player has to do right now, and id and kind of the being it is about. */
  part?: JointPart | ScenePart;
  foe?: [id: number, kind: number];
  /** Everyone who waits until somebody looks after them. */
  guests?: number[];
  /** The threads of the web that have been cut. */
  cut?: number[];
  /** A contest of two: how far the other one is. */
  rival?: number;
  /** It is a chapter of an adventure. */
  tale?: Tale;
  /** Beside somebody of the party whose task nobody can share: the id, and name and lesson of that task. */
  with?: number;
  their?: [task: string, step: number];
  /** Shared with the party: number in the party and share of the goal, for everyone who works on it. */
  team?: [n: number, share: number][];
}

/** One of the tasks to choose from. */
export interface TaskOffer {
  k: string;
  goal: number;
  job: string;
  zone?: number;
  risk?: 1 | 2 | 3;
  xp: number;
  e: number;
}

/** Skills, abilities and flower patch of the player. */
export interface SelfSummary {
  xp: number[];
  trait: string;
  perks: string[];
  picks: number;
  /** Share of the way to the next ability, 1 when there is none left. */
  next: number;
  streak: number;
  /** Flower patch the player can dance for, or 0. */
  site: { x: number; z: number; sp: number } | 0;
  /** The lineage: its level, its points and the tree of this side. */
  kin: number;
  pts: number;
  tree: Tree;
  /** What the player wears, see packStyle() in shared/lineage.ts. */
  style: number;
  /** Length of this life in days of a bee. */
  days: number;
}

export interface WeatherReport {
  n: string;
  cloud: number;
  rain: number;
  fog: number;
  snow: number;
  windX: number;
  windZ: number;
  temp: number;
}

/** The player was hurt: damage, cause, place and id of the attacker (0: nobody). */
export interface HurtReport {
  d: number;
  c: string;
  x: number;
  y: number;
  z: number;
  id: number;
}

/** A blow of the player has landed: target, damage, health left in percent, 1 when it was the last or a critical one, or went in
 * between the plates. */
export interface HitReport {
  id: number;
  d: number;
  hp: number;
  end?: number;
  k?: number;
  crit?: number;
  soft?: number;
}

/** An event of the whole meadow. k: its kind, n: progress, s: seconds left, fresh: 1 when it has just begun. */
export interface MeadowEvent {
  k: string;
  n: number;
  goal: number;
  s: number;
  zone: number;
  at: [number, number, number];
  fresh: number;
  /** The one it is about: the queen of the swarm, or the mouse. */
  id?: number;
  /** The swarm. hp: health of the queen in percent, alone: 1 when nobody is with her, to: the hollow in which it will live. */
  hp?: number;
  stage?: SwarmStage;
  alone?: number;
  to?: [number, number, number];
}

interface FromBee {
  by: string;
}
interface FromEntity extends FromBee {
  id: number;
}
interface Point {
  x: number;
  y: number;
  z: number;
}

/** banned: by the guard, for a while. excluded: banned by the admin. kicked: taken out by the admin. */
export interface RefusalReport {
  why: 'banned' | 'crowded' | 'lives' | 'excluded' | 'kicked';
  /** Seconds until the page may connect again, or 0 when the connection stays. */
  s: number;
  /** End of a ban by the admin, ms since 1970; 0: for good. */
  until?: number;
  reason?: string;
}

/**
 * transfer: a code for a device that is at hand. backup: a code to write down. signout: only this device stays.
 * child: makes the account that of a child, or ends that. logins: only asks. unlink: one login no longer opens it.
 */
export type AccountRequest = 'transfer' | 'backup' | 'signout' | 'child' | 'logins' | 'unlink';
/** `delete` is answered with the message `erased`. */
export type AccountWish = AccountRequest | 'delete';
export interface AccountAnswer {
  do: AccountRequest;
  code?: string;
  /** Seconds until the code is worth nothing. The one to write down has no such end. */
  s?: number;
  /** Browsers that are signed in. */
  devices: number;
  /** Whether there is a code that the player has written down. */
  backup: 0 | 1;
  /** After a request of this name: whether it is the account of a child now. */
  child?: 0 | 1;
  logins: LoginNote[];
}

/**
 * Somebody asks the player into a family, or (offer) two who are often together are asked whether they want to be one.
 * name, emblem and color: of the family that is there already. head: the page words the name of a new one.
 */
export interface FamilyQuestion extends FromBee, Partial<Seal> {
  /** Seconds to answer. */
  s: number;
  name?: string;
  offer?: 1;
  /** Of an offer: the other one, and whether it is a child. */
  id?: number;
  child?: 1;
  head?: 1;
}

/** Content of every message, by its name. */
export interface ServerMessages {
  // ---- session ----
  welcome: Welcome;
  peek: Peek;
  ranking: Ranking;
  /** A week of the league or a year of the colony is over. missed: while the player was away. */
  results: { week?: Outcome; year?: YearOutcome; missed?: 1 };
  /** Messages and news. old: from the time before the player came; they replace what the page has. */
  chat: { l: ChatLine[]; old?: 1 };
  /** The last message was not sent. n: minutes, for a player who is muted. */
  chatno: { why: ChatRefusal; n: number };
  /** These lines are taken back, by their numbers. */
  chatgone: { l: number[] };
  /**
   * Whether the player can use the chat. from: the age from which it is open in this country. young: the player has said
   * that this is still to come, so nothing about the visit may be counted.
   */
  chatgate: { is: ChatGate; from: AgeGroup; young?: 1 };
  /** The bee was opened in another tab. */
  other: object;
  /** This page is too old for the server, which has closed the connection. See MIN_PROTOCOL. */
  outdated: object;
  /** The account of this page was deleted, here or somewhere else. */
  erased: object;
  /** The name of the player broke the rules. This is the new one. */
  renamed: { name: string };
  /** Nobody else fits into the meadow. */
  full: object;
  /** There is no place for another hornet. */
  nohornet: object;
  /** The server does not let the player in, or has taken the player out of the game. */
  refused: RefusalReport;
  /** The player seems to be away and has `s` seconds to show a sign of life. */
  away: { s: number };
  /** The player was away for too long: the bee rests, and its place is free. */
  rest: object;
  account: AccountAnswer;
  /** The server has the settings of the player, and this is their time. */
  settings: { at: number };
  /** The key for the account of a code, and whose it is. Null: the code opens nothing. */
  recovered: { token: string | null } & Partial<Omit<KeyHolder, 'key'>>;
  /** Instead of `welcome`: a life has ended while the player was away. The next one begins when the player has chosen. */
  missed: { card: Card };
  /** offer: the player should hear now that a code keeps the account. */
  death: { card: Card; offer?: 1 };
  /** The same for somebody who has played for `h` hours without dying. */
  keepsafe: { h: number };

  // ---- lineage ----
  lineage: LineageView;
  /** The finished lives of the player and the adventures that it has finished with others, or the card of the life `id`:
   *  null when there is none. */
  album: { l: AlbumEntry[]; pages?: SharedPage[] } | { id: number; card: Card | null };
  /** The lineage has reached level `lv`. from: the level before, -1 when the player hears of it for the first time.
   *  free: points that wait to be given to the tree. */
  kin: { lv: number; from: number; free: number };
  /** A new entry in the notebook, see shared/notebook.ts, and the points for the lineage. */
  note: { k: string; pts: number };

  /** The goals of the week, and one that is reached: `left` more wait. family: it was the goal of this family. */
  goals: GoalsView;
  goal: { k: GoalKind; n: number; pts: number; left: number; family?: string };

  // ---- family ----
  /** The family of the player as it is now, or null. view: what its window shows, when the page has asked for it. */
  family: { now: FamilyNow | null; view?: FamilyView | null };
  /** All families of which somebody is here. */
  families: { l: FamilyHere[] };
  familynews: { k: FamilyNews; by: string };
  familyask: FamilyQuestion;
  /** Who could be asked into the family. */
  familypeople: { l: FamilyCandidate[] };
  /** What has happened while the player was away. */
  familyaway: AwayNews;
  familylevel: { lv: number; from: number };

  // ---- world ----
  col: Colony;
  /** News about the colony, for example 'queendead'. */
  colony: { e: string };
  /** The new queen has hatched, and the player has fed her `n` times. */
  crowned: { n: number };
  /** The nest of the hornets and its storeys. xp: what the player has earned with it. Only hornets are told. */
  nest: { e: 'founded' | 'grown' | 'ended'; n: number; xp?: number };
  wx: WeatherReport;
  /** Hazards on arrival: 1 for every web that is whole, and whether pesticide is in the air. */
  hz: { webs: number[]; spray: number };
  /** Web `i`: 0 broken, 1 whole again, 2 the player is caught in it. */
  web: { i: number; on: number };
  /** Pesticide starts in `s` seconds, or has ended. */
  spray: { on: number; s?: number };
  event: MeadowEvent;
  evend: { k: string; ok: number; mine: number; xp?: number; lost?: number };

  // ---- tasks and progress ----
  me: SelfSummary;
  duty: Duty;
  done: {
    k: string;
    step: number;
    e: number;
    xp: number;
    /** Points for the ranking. */
    pts: number;
    job: string;
    total: number;
    zone?: number;
    risk?: 1 | 2 | 3;
    streak: number;
    /** Who has done it with the player. */
    by?: string;
    /** The party has done it. */
    team?: 1;
    /** A contest of two: what the player and the other one have reached, and how often each of them has won it so far. */
    n?: number;
    rival?: number;
    wins?: [own: number, other: number];
    /** It was a chapter of an adventure. */
    tale?: Tale;
  };
  calm: { k: string };
  late: object;
  /** In the middle of a livelier task. n: a number, id: the being that it is about, s: seconds. */
  scene: { e: SceneEvent; n?: number; id?: number; s?: number };
  /** Continuous work is finished. k: what it has filled, e: why, more: the flower has something else. */
  load: { k: Load; e: LoadEnd; more?: 1 };
  /** The best flight of the course of this race: its time, 0 when there is none, and its way, see shared/ghost.ts. */
  ghost: { ms: number; path: number[] };
  /** Difference to the best flight at a ring, in ms. */
  split: { d: number };
  /** A race is finished: its time and the best one before, 0 when there was none. two: a relay, whose times belong to the
   *  two who have flown it. */
  raced: { ms: number; best: number; two?: 1 };
  /** Different flowers of this flight and the points they are worth, see shared/haul.ts; then paid, and lost. */
  haul: { n: number; pts: number };
  haulpaid: { n: number; pts: number };
  haullost: { n: number; pts: number };
  /** Flower `i` nearby carries golden dew for `s` seconds; then the points for taking it. */
  gold: { i: number; s: number };
  goldgot: { pts: number };
  /** The storm front has reached the player. */
  caught: object;
  /** Royal jelly. n: tasks collected, s: seconds that it still works, by: the friend whose drop it was. glow: the same for a
   *  bee nearby. */
  surge: { n: number; s: number; by?: string };
  glow: { id: number; s: number };
  offer: { s: number; cur: number; l: TaskOffer[] };
  perk: { l: string[]; n: number };
  perked: { k: string };
  level: { job: string; lv: number };
  /** Quality of a timed piece of work, and how many good ones in a row. */
  work: { q: number; n: number };

  // ---- fight ----
  hurt: HurtReport;
  hit: HitReport;
  slain: { k: number; xp: number; own: number };
  grabbed: object;
  /** The player wrestles with the bee `id`, and has won. */
  grapple: { id: number };
  pinned: object;
  cling: { n: number };
  /** A hornet has shaken off `n` bees. */
  shaken: { n: number };
  ballkill: object;
  /** The player has burst out of a ball of `n` bees. */
  burst: { n: number };
  /** The opponent is no match for the player: this fight gives no points. */
  unfair: FromEntity;
  /** The opponent is of the same family, and the fight gives no points either. */
  relative: FromEntity;
  alarm: Point;
  hunt: { id: number };
  chase: { id: number };
  stalk: { id: number; k: number };
  frog: { id: number };
  /** 1: the player flies too high, 2: the bird attacks. */
  bird: { w: number; id?: number };
  spared: FromEntity;
  unprotected: object;
  /** An animal of kind `k` strikes in `s` seconds. */
  aim: { id: number; k: number; s: number };
  unaim: { id: number };
  dodge: { id: number; k: number };

  // ---- other bees ----
  down: { c: string; s: number };
  coming: { n: number };
  sos: FromEntity & Point;
  saved: FromBee;
  rescued: FromBee;
  fed: FromBee;
  groomed: FromBee;
  /** A friend warms the player, or has warmed the player up. gave: the player has warmed the friend. */
  warms: FromEntity;
  warmed: FromEntity & { gave?: 1 };
  ask: FromEntity;
  nodance: FromEntity;
  danceroom: FromEntity;
  dance: { by: string; x: number; z: number; sp: number; k: number };
  followers: { n: number };
  bornfrom: { by: string; n: number };
  raised: FromBee;
  friend: FromEntity;
  /** Scent signal `k` of a player nearby. */
  sig: { id: number; k: number } & Point;

  // ---- party ----
  /** All members, the leader first; `me` is the own number. Empty: no party. share: they have their tasks in common. */
  party: { me: number; l: PartyMember[]; share?: 0 | 1 };
  /** Who could be invited. */
  people: { l: PartyCandidate[] };
  /** Someone invites the player; the answer is possible for `s` seconds. */
  invited: FromEntity & { s: number };
  mates: { l: MatePlace[] };
  partynews: { k: PartyNews; by: string };
  /** What somebody has done with the task that all of them share. */
  teamnews: { k: TeamNews; by: string };
  /** The bond with a member has reached step `lv`. */
  bond: FromEntity & { lv: number };
  /** A friend has called with the signal "come here": the way there is shown for `s` seconds. */
  call: FromEntity & { s: number };
  /** Does the player want to do the task `k` with a member of the party, or the next chapter of an adventure? The answer is
   *  possible for `s` seconds. */
  joint: FromEntity & { k: JointTask; tale?: Tale; s: number };
  jointnews: { k: JointNews; by: string };
  /** In the middle of a task for two. id: the body that it is about, n: beats so far, s: seconds until it begins. */
  jointevent: { e: JointEvent; id?: number; n?: number; s?: number };
  /** What the player could do with a member of the party. */
  joints: Possibilities;
  /** Friends, open questions and blocked players, and who can invite the player. */
  friends: { who: Inviters; l: FriendInfo[] };
  /** Someone would like to be a friend; the question is shown for `s` seconds. */
  friendask: { key: string; by: string; s: number };
}

/** Events of the connection itself. */
export interface ConnectionEvents {
  open: null;
  close: CloseEvent;
}

export type NetEvents = ServerMessages & ConnectionEvents;

/** Answer to a ping: the client's time of sending in ms, and the clock of the server in seconds. */
export interface Pong {
  t: 'pong';
  c: number;
  s: number;
}
/** Messages that were collected for one snapshot. */
export interface MessageBatch {
  t: 'ev';
  l: ServerMessage[];
}
export type ServerMessage = {
  [Name in keyof ServerMessages]: { t: Name } & ServerMessages[Name];
}[keyof ServerMessages];
export type ServerFrame = Pong | MessageBatch | ServerMessage;
