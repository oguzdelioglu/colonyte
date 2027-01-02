import type { Load, LoadEnd } from '../../../../shared/actions.ts';
import type { Tale } from '../../../../shared/adventures.ts';
import type { AwayNews, FamilyNews } from '../../../../shared/family.ts';
import type { GoalKind } from '../../../../shared/goals.ts';
import type { JointEvent, JointNews, JointTask } from '../../../../shared/joint.ts';
import type { PartyNews, TeamNews } from '../../../../shared/party.ts';
import type { Outcome, YearOutcome } from '../../../../shared/results.ts';
import type { SceneEvent } from '../../../../shared/scenes.ts';
import type { Duty } from '../../game/guide.ts';
import type { Colony } from '../../game/session.ts';
import type { MeadowEvent } from '../../net/messages.ts';
import type { Offer } from '../choice.ts';
import type { DoneMessage } from './task-card.ts';

/** Flags are sent as 1, or 0 or nothing. */
type Bit = 0 | 1 | undefined;
/** `by` is the name of the other bee; it can be empty. */
interface FromBee {
  by?: string;
}

/** The messages of the server that the HUD shows. Short names save bandwidth. */
export interface ServerMessages {
  // ---- tasks ----
  /** Tasks to choose from. l: the tasks, cur: index of the current one, s: seconds. */
  offer: { l: Offer[]; cur: number; s: number };
  duty: Duty;
  done: DoneMessage;
  /** Too slow for a race. */
  late: object;
  ghost: object;
  /** Difference to the best flight at a ring, in ms. */
  split: { d: number };
  /** A race is finished. best: the best time before, or 0. two: a relay, which belongs to both. */
  raced: { ms: number; best: number; two?: Bit };
  /** Bonus of this flight. n: different flowers, pts: points. */
  haul: { n: number; pts: number };
  haulpaid: { n: number; pts: number };
  haullost: { n: number; pts: number };
  /** Golden dew: a flower nearby has it, or the player has taken it. */
  gold: object;
  goldgot: { pts: number };
  calm: object;
  /** In the middle of a livelier task. n: a number, id: the being that it is about, s: seconds. */
  scene: { e: SceneEvent; n?: number; id?: number; s?: number };
  /** A timed press. q: grade, n: good ones in a row. */
  work: { q: number; n: number };
  /** Continuous work is finished. k: what it has filled, e: why, more: the flower has something else. */
  load: { k: Load; e: LoadEnd; more?: Bit };

  // ---- mastery ----
  /** Abilities to choose from. l: their names, n: how many may be chosen. */
  perk: { l: string[]; n: number };
  perked: { k: string };
  level: { job: string; lv: number };
  me: { perks?: string[]; trait?: string; next?: number };

  // ---- lineage ----
  /** A new level. from: the one before, or -1. free: points for the tree. */
  kin: { lv: number; from: number; free: number };
  /** A new entry in the notebook. */
  note: { k: string; pts: number };
  /** A goal of the week is reached, and `left` more wait. family: it was the goal of this family. */
  goal: { k: GoalKind; n: number; pts: number; left: number; family?: string };
  /** A week of the league or a year of the colony is over. missed: while the player was away. */
  results: { week?: Outcome; year?: YearOutcome; missed?: 1 };

  // ---- family ----
  familynews: { k: FamilyNews; by: string };
  familyask: FromBee;
  familyaway: AwayNews;
  familylevel: { lv: number; from: number };

  // ---- fight ----
  /** The player was hurt. d: damage, c: cause, x and z: where it came from. */
  hurt: { d: number; c: string; x: number; z: number };
  /** The player hit. d: damage, hp: health left in percent, end: the enemy is beaten,
   *  soft: it went in between the plates. */
  hit: { id: number; d: number; hp?: number; end?: Bit; crit?: Bit; soft?: Bit };
  /** An animal was beaten. k: its kind, own: by the player alone. */
  slain: { k: number; own: Bit; xp: number };
  aim: object;
  dodge: object;
  grabbed: object;
  /** The player wrestles with another bee, and has won. */
  grapple: object;
  pinned: object;
  alarm: object;
  frog: object;
  /** The enemy `id` is after the player. rival: it is a robber bee and not a hornet. */
  hunt: { id: number; rival?: Bit };
  /** The attack of a hornet had no effect: the other one is a new player. */
  spared: FromBee & { id: number };
  /** The player is no longer new: hornets may hunt the bee from now on. */
  unprotected: object;
  /** w: 2 when the bird attacks, otherwise it only watches. */
  bird: { w: number };
  /** on: 2 when the player is caught. */
  web: { on: number };
  /** A hornet has shaken bees off. */
  shaken: object;
  ballkill: object;
  /** A hornet has burst out of a ball. */
  burst: object;
  /** The opponent is no match, or of the same family: no points. */
  unfair: FromBee & { id: number };
  relative: FromBee & { id: number };

  // ---- colony ----
  event: MeadowEvent;
  /** An event ended. mine: the player had a share and gets xp for it, lost: honey that was stolen. */
  evend: { k: string; ok: Bit; mine: Bit; xp?: number; lost?: number };
  /** The storm front has reached the player. */
  caught: object;
  colony: { e: string };
  /** The new queen has hatched, and the player has fed her `n` times. */
  crowned: { n: number };
  /** The nest of the hornets and its storeys. xp: what the player has earned with it. */
  nest: { e: 'founded' | 'grown' | 'ended'; n: number; xp?: number };
  col: Colony;
  /** State of the hazards when the player joins. */
  hz: { spray: Bit };
  /** s: seconds until the gardener begins. */
  spray: { on: Bit; s?: number };

  // ---- other bees ----
  groomed: FromBee;
  fed: FromBee;
  /** A friend warms the player, or has warmed the player up. gave: the player has warmed the friend. */
  warms: FromBee & { id: number };
  warmed: FromBee & { id: number; gave?: Bit };
  ask: FromBee & { id: number };
  /** Another bee dances. sp: flower, k: round of the dance. */
  dance: FromBee & { x: number; z: number; sp: number; k: number };
  nodance: object;
  danceroom: object;
  followers: { n: number };
  sos: FromBee & { id: number };
  saved: FromBee;
  rescued: FromBee;
  /** n: how many bees come to help. */
  coming: { n: number };
  bornfrom: FromBee;
  raised: FromBee;
  friend: FromBee;
  /** k: position of the signal in SIGNAL_LOOKS. */
  sig: { id: number; k: number };

  // ---- party ----
  partynews: { k: PartyNews; by: string };
  /** What somebody has done with the task that all of them share. */
  teamnews: { k: TeamNews; by: string };
  friendask: { key: string; by: string; s: number };
  invited: FromBee;
  /** A task for two that could begin, and what becomes of it. */
  joint: { k: JointTask; tale?: Tale; id: number; by: string };
  jointnews: { k: JointNews; by: string };
  /** In the middle of a task for two. id: the body that it is about, n: beats so far, s: seconds until it begins. */
  jointevent: { e: JointEvent; id?: number; n?: number; s?: number };
  /** The bond with a member has reached the step `lv`. */
  bond: { id: number; by: string; lv: number };
  /** A friend calls with the signal "come here", and the way to it is shown. s: seconds. */
  call: { id: number; by: string; s: number };
  /** The player has played for `h` hours, and nothing but this browser opens the account. */
  keepsafe: { h: number };
  /** The name of the player broke the rules. This is the new one. */
  renamed: { name: string };

  /** A new life begins. */
  welcome: object;
}
