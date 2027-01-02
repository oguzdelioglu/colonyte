import type { Tale } from '../../shared/adventures.ts';
import type { Job } from '../../shared/constants.ts';
import type { JointPart } from '../../shared/joint.ts';
import type { ScenePart } from '../../shared/scenes.ts';

/** Where a duty takes place: x, y, z and radius. */
export type At = [number, number, number, number];

/** An enemy: id and kind. */
export type Foe = [id: number, kind: number];

export type Risk = 1 | 2 | 3;

/** A task of a player. Stored with the life and sent to the client, so the names of the fields must not change. */
export interface Duty {
  /** name of the duty. It is also the name of the counter that advances it */
  k: string;
  goal: number;
  /** progress towards the goal */
  n: number;
  job: Job | '';
  /** number of the lesson, or PLAIN */
  step: number;
  /** indexes of the lessons that are still to come */
  left?: number[];
  at?: At;
  /** number of the zone, in the order of ZONE_KEYS */
  zone?: number;
  /** number of the course of a race */
  course?: number;
  /** species already tasted, or bees already groomed */
  seen?: number[];
  /** urgent duty: id of the target */
  who?: number;
  /** seconds left */
  ttl?: number;
  /** task for two, see joint.ts: id of the other one */
  mate?: number;
  /** livelier task, see scenes.ts: number of its scene, and the only cell that counts, if there is one */
  scene?: number;
  cell?: number;
  /** the same: ids of those who wait until somebody looks after them, and the threads of a web that have been cut */
  guests?: number[];
  cut?: readonly number[];
  /** both of these: what to do right now, and the being it is about */
  part?: JointPart | ScenePart;
  foe?: Foe;
  /** contest of two: what the other one has reached, and at the end how often each of them has won it, the own wins first */
  rival?: number;
  wins?: [own: number, other: number];
  /** chapter of an adventure of two: its name, and the number of the chapter, counted from 0 */
  tale?: Tale;
  /** urgent duty or task for two: what to return to afterwards */
  back?: Duty | null;
  /** work that a party shares, see team.ts: the goal for somebody who does it alone */
  solo?: number;
  /** accompanying somebody of the party: the id of that one, and name and lesson of their work */
  with?: number;
  their?: [name: string, step: number];
  /** 1 calm, 2 risky, 3 deadly */
  risk?: Risk;
}

/** Progress is added up from fractions, so a goal counts as reached when only this much is missing. */
export const ROUNDING_TOLERANCE = 1e-6;

export const isComplete = (duty: Duty) => duty.n >= duty.goal - ROUNDING_TOLERANCE;

/** The same share of another goal. What is counted in whole steps stays whole, and nothing is finished by rounding. */
export function progressTowards(goal: number, duty: Duty): number {
  const n = (duty.n * goal) / duty.goal;
  const isCounted = Number.isInteger(goal) && Number.isInteger(duty.n);
  return isCounted && !isComplete(duty) ? Math.min(goal - 1, Math.round(n)) : n;
}

/** Whether it has interrupted other work, which goes on in the background. */
export const isInterruption = ({ who, mate }: Duty) => who !== undefined || mate !== undefined;

/** Whether everybody in the party works on it. */
export const isShared = ({ solo }: Duty) => solo !== undefined;

/** Beside somebody of the party whose work nobody can share. */
export const ESCORT = 'escort';

/** Nothing to do for a moment, between two tasks of a party. */
export const isPause = ({ goal }: Duty) => goal <= 0;

/** Number of whole steps done: rings passed, or stages of a trip. */
export const stepsDone = (duty: Duty) => Math.floor(duty.n + ROUNDING_TOLERANCE);
