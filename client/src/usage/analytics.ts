// Counts visits and a few milestones with Google Analytics and PostHog. Nothing is loaded and nothing is sent before
// the player allows it. It works on the public site only, so local servers, tests and copies of the game are never
// counted. Names of players never leave the game.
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
  first_flight: { side: Side };
  duty_done: { duty: string };
  life_end: { side: Side; cause: string; age_days: number };
  world_event_end: { world_event: string; won: number };
  /** Time in the game since the last message of this kind. */
  play_time: { side: Side; seconds: number; fps: number; quality: string };
  invite_shared: Record<string, never>;
  connection_lost: { side: Side };
  game_error: { message: string };
}

/** A service that counts. */
export interface Counter {
  start(): void;
  /** Ends the counting at once and removes everything that was stored in the browser. */
  stop(): void;
  count(name: string, values: object): void;
}

type Consent = 'yes' | 'no' | '';
type Milestone = [name: string, values: object];

const COUNTERS: Counter[] = [google, posthog];
/** Milestones that are kept in the page while the question is open. */
const MAX_WAITING = 10;

/** Whether this address is counted at all. */
export const isCounted = () => location.hostname === SITE || location.hostname === `www.${SITE}`;

/** The answer of the player; '' as long as there is none. */
export const consent = () => load('usage') as Consent;

let isCounting = false;
let waiting: Milestone[] = [];

/** Starts counting if the player has allowed it. */
export function startAnalytics() {
  if (isCounting || !isCounted() || consent() !== 'yes') return;
  isCounting = true;
  for (const counter of COUNTERS) counter.start();
  for (const [name, values] of waiting) for (const counter of COUNTERS) counter.count(name, values);
  waiting = [];
}

/** Remembers the answer. A no stops the counting at once. */
export function answerConsent(isAllowed: boolean) {
  save('usage', isAllowed ? 'yes' : 'no');
  if (isAllowed) {
    startAnalytics();
    return;
  }
  isCounting = false;
  waiting = [];
  for (const counter of COUNTERS) counter.stop();
}

export function countMilestone<Name extends keyof Milestones>(name: Name, values: Milestones[Name]) {
  if (isCounting) for (const counter of COUNTERS) counter.count(name, values);
  else if (isCounted() && !consent() && waiting.length < MAX_WAITING) waiting.push([name, values]);
}
