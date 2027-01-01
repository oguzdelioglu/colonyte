import type { Job } from '../../shared/constants.ts';
import type { JointPart } from '../../shared/joint.ts';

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
  /** task for two, see joint.ts: id of the other one, what to do right now, and the animal or robber it is about */
  mate?: number;
  part?: JointPart;
  foe?: Foe;
  /** urgent duty or task for two: what to return to afterwards */
  back?: Duty | null;
  /** 1 calm, 2 risky, 3 deadly */
  risk?: Risk;
}

/** Progress is added up from fractions, so a goal counts as reached when only this much is missing. */
export const ROUNDING_TOLERANCE = 1e-6;

export const isComplete = (duty: Duty) => duty.n >= duty.goal - ROUNDING_TOLERANCE;

/** Whether it has interrupted other work, which goes on in the background. */
export const isInterruption = ({ who, mate }: Duty) => who !== undefined || mate !== undefined;

/** Number of whole steps done: rings passed, or stages of a trip. */
export const stepsDone = (duty: Duty) => Math.floor(duty.n + ROUNDING_TOLERANCE);
