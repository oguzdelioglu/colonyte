// What all tasks for two have in common. Each kind is a class of its own in this folder, see shared/joint.ts for the rules.
import type { Job } from '../../shared/constants.ts';
import type { JointPart, JointTask } from '../../shared/joint.ts';
import { type At, ROUNDING_TOLERANCE } from '../duty/types.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';

/** The place of one of the two within `members`. */
export type Seat = 0 | 1;
export const SEATS: readonly Seat[] = [0, 1];
export const otherSeat = (seat: Seat): Seat => (seat === 0 ? 1 : 0);

/** What one of the two has to do right now. */
export interface Assignment {
  part: JointPart;
  /** where, unless the page knows it: the other one, the hive, a flower */
  at?: At;
  /** the enemy it is about */
  foe?: Entity;
}

export type Pair = [Entity, Entity];

/** A task for two that is going on. */
export abstract class Joint {
  abstract readonly k: JointTask;
  abstract readonly goal: number;
  readonly game: Game;
  /** Whoever loses the connection for a moment comes back with another body, which then takes the same seat. */
  readonly members: Pair;
  /** Progress towards the goal. */
  n = 0;
  /** Seconds left, when the page has to show them. */
  ttl: number | undefined;
  /** The course of a race. */
  course: number | undefined;

  constructor(game: Game, members: Pair) {
    this.game = game;
    this.members = members;
  }

  abstract partOf(seat: Seat): Assignment;
  abstract jobOf(seat: Seat): Job;

  /** In every tick. */
  step() {}
  /** Once per second. False: the task has become impossible. */
  review(): boolean {
    return true;
  }
  /** One of the two has done something that the game counts. */
  onDeed(_seat: Seat, _deed: string, _amount: number) {}
  /** It is over, whether it was finished or not. */
  end() {}

  get isDone() {
    return this.n >= this.goal - ROUNDING_TOLERANCE;
  }

  /** What comes first in a task that takes place at home. Null: both are there. */
  protected wayHome(seat: Seat): Assignment | null {
    if (!isHome(this.members[seat])) return { part: 'home' };
    return isHome(this.members[otherSeat(seat)]) ? null : { part: 'await' };
  }

  /** Distance between the two, in cm. */
  protected get distance() {
    const [one, two] = this.members;
    return Math.sqrt(one.distanceSquaredTo(two.body));
  }
}

/** In the own hive or nest. */
export const isHome = ({ inside }: Entity) => inside > 0.5;

/** Nothing more fits in, or so little that it makes no difference. */
const FULL_LOAD = 0.97;
/** A full crop or full baskets end the gathering early: some fields give only one of the two. */
export const isLoaded = (entity: Entity) =>
  entity.pollen > FULL_LOAD || entity.nectar + entity.water > FULL_LOAD || entity.resin > FULL_LOAD;
/** Counters of what a bee takes from a flower. */
export const isGathering = (deed: string) => deed === 'sip' || deed === 'gather';
