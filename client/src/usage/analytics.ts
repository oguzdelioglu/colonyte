// Counts visits and a few milestones with Google Analytics and PostHog. The counting is on from the beginning and ends
// at once when the player says no. It works on the public site only, so local servers, tests and copies of the game are
// never counted. Names of players never leave the game.
import type { Adventure } from '../../../shared/adventures.ts';
import type { GoalKind } from '../../../shared/goals.ts';
import type { Grounding } from '../../../shared/grounding.ts';
import type { LoginWay } from '../../../shared/login.ts';
import type { Device } from '../game/device.ts';
import type { PadKind } from '../game/pad-kinds.ts';
import { seat } from '../game/seat.ts';
import { serverAddress } from '../platform/addresses.ts';
import { shell } from '../platform/shell.ts';
import { isSpared, onPerson } from '../ui/people.ts';
import { load, save } from '../ui/storage.ts';
import { SITE } from './address.ts';
import { google } from './google.ts';
import { posthog } from './posthog.ts';

export type Side = 'bee' | 'hornet';

/** Milestones of the game. The names are also used in the reports of both services. */
interface Milestones {
  /** The game has loaded and the player can start. */
  game_ready: { load_seconds: number; quality: string };
  join_game: { side: Side };
  /** The player has begun another life after the life card. lives: how many have ended. */
  next_life: { side: Side; lives: number; seconds: number };
  first_flight: { side: Side };
  /** The player has pressed the fly key and could not take off at once. seconds: until it could, or gave up. */
  flight_refused: { reason: Grounding; seconds: number; took_off: boolean };
  /** The first press on a gamepad in this visit. pad: how its buttons are labelled. */
  gamepad_used: { pad: PadKind };
  /** For the first time in this visit two people play at one screen. */
  two_players: { devices: 'keys_and_gamepad' | 'two_gamepads'; tv: boolean };
  duty_done: { duty: string };
  /** Two players have finished a chapter of an adventure, 1 to 4. */
  chapter_done: { adventure: Adventure; chapter: number };
  life_end: { side: Side; cause: string; age_days: number };
  world_event_end: { world_event: string; won: number };
  /** Time in the game since the last message of this kind. device: what the player steers with at the end of it. */
  play_time: { side: Side; seconds: number; fps: number; quality: string; device: Device };
  /** The lineage has reached one of the levels that are counted. */
  lineage_level: { level: number };
  /** The bond with another player has reached this step, 1 to 5. */
  bond_step: { step: number };
  /** A goal of the week is reached. family: the one of the whole family. */
  goal_reached: { goal: GoalKind; family: boolean };
  /** how: by hand in the window of the family, or with one key when the game has asked two players */
  family_founded: { how: 'hand' | 'offer' };
  family_joined: { how: 'invitation' | 'offer' };
  /** The family has reached one of the levels that are counted. Every member who is there counts it. */
  family_level: { level: number };
  /** The window of the lineage is opened. from: what stands behind it. */
  lineage_opened: { from: 'game' | 'menu' | 'card' };
  /** Somebody has signed in. linked: an account has a login now. opened: the login has brought one. new: to begin with it. */
  login: { way: LoginWay; what: 'linked' | 'opened' | 'new' };
  invite_shared: Record<string, never>;
  connection_lost: { side: Side };
  game_error: { message: string };
}

/** A service that counts. */
export interface Counter {
  start(): void;
  /** Counts nothing for a while. */
  pause(isPaused: boolean): void;
  /** Ends the counting at once and removes everything that was stored in the browser. */
  stop(): void;
  count(name: string, values: object): void;
}

type Consent = 'yes' | 'no' | '';

/** No app of a store carries the script of Google. */
const COUNTERS: Counter[] = shell ? [posthog] : [google, posthog];

/** Whether this page is counted at all. Of two halves at one screen only the first one is: it is one visit. */
export function isCounted(): boolean {
  const { hostname } = new URL(serverAddress('/'));
  return seat !== 2 && (hostname === SITE || hostname === `www.${SITE}`);
}

/** The answer of the player; '' as long as there is none. */
export const consent = () => load('usage') as Consent;

/** Visits are counted until the player says no. */
export const isAllowed = () => consent() !== 'no';

let isCounting = false;

/** Starts counting unless the player has said no. Children are never counted. */
export function startAnalytics() {
  if (isCounting || !isCounted() || !isAllowed() || isSpared()) return;
  isCounting = true;
  for (const counter of COUNTERS) counter.start();
}

onPerson(() => {
  if (isCounting) for (const counter of COUNTERS) counter.pause(isSpared());
  else startAnalytics();
});

/** Remembers the answer. A no stops the counting at once. */
export function answerConsent(isYes: boolean) {
  save('usage', isYes ? 'yes' : 'no');
  if (isYes) {
    startAnalytics();
    return;
  }
  isCounting = false;
  for (const counter of COUNTERS) counter.stop();
}

export function countMilestone<Name extends keyof Milestones>(name: Name, values: Milestones[Name]) {
  if (isCounting && !isSpared()) for (const counter of COUNTERS) counter.count(name, values);
}
