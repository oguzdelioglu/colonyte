// Lantern: at night a firefly goes along with one of the two, and only in its light the other one finds the flowers.
// Half-way the two change places.
import type { Job } from '../../shared/constants.ts';
import { LANTERN } from '../../shared/joint.ts';
import { nightObstacle } from '../duty/conditions.ts';
import type { Game } from '../game.ts';
import { type Assignment, isGathering, isLoaded, Joint, otherSeat, type Seat } from './types.ts';

const HALF = LANTERN.units / 2;

export class Lantern extends Joint {
  readonly k = 'lantern';
  readonly goal = LANTERN.units;
  /** Who gathers. The other one has the light. */
  private gatherer: Seat = 0;

  static obstacle(game: Game) {
    return nightObstacle(game);
  }

  private get isLit() {
    return this.members[otherSeat(this.gatherer)].isOnFeet && this.distance <= LANTERN.light;
  }

  override onDeed(seat: Seat, deed: string, amount: number) {
    if (seat === this.gatherer && isGathering(deed) && this.isLit) this.gather(amount);
  }

  private gather(amount: number) {
    const isFirstHalf = this.n < HALF;
    this.n = Math.min(isFirstHalf ? HALF : this.goal, this.n + amount);
    if (!isFirstHalf || this.n < HALF) return;
    // the one who has gathered takes the light now
    this.tell('changed', { id: this.members[this.gatherer].id });
    this.gatherer = otherSeat(this.gatherer);
  }

  /** Whoever can carry no more has done its half. */
  override review(): boolean {
    if (isLoaded(this.members[this.gatherer]) && this.isLit) this.gather(HALF);
    return true;
  }

  partOf(seat: Seat): Assignment {
    if (seat === this.gatherer) return { part: this.isLit ? 'pick' : 'dark' };
    return { part: this.isLit ? 'shine' : 'near' };
  }

  jobOf(): Job {
    return 'forager';
  }
}
