// Relay race: the two fly through the rings of a race in turn. Whoever has to wait is already on the way to the next one. In
// an adventure it is a flight to a far place, without a clock.
import type { Job } from '../../shared/constants.ts';
import { RELAY } from '../../shared/joint.ts';
import { RACE_COURSES, RINGS, ringAt } from '../../shared/rings.ts';
import { flightObstacle } from '../duty/conditions.ts';
import type { Game } from '../game.ts';
import { type Assignment, Joint, type Seat } from './types.ts';

export class Relay extends Joint {
  readonly k = 'relay';
  readonly goal = RINGS.relay!;
  private startedAt = 0;

  constructor(...setup: ConstructorParameters<typeof Joint>) {
    super(...setup);
    this.course ??= this.game.rng.int(RACE_COURSES);
  }

  static obstacle(game: Game) {
    return flightObstacle(game);
  }

  partOf(seat: Seat): Assignment {
    const isTurn = this.n % 2 === seat;
    // while the other one flies to the last ring there is no next one
    const ring = Math.min(isTurn ? this.n : this.n + 1, this.goal - 1);
    return { part: isTurn ? 'fly' : 'wait', at: ringAt(this.game.world, 'relay', ring, this.course) };
  }

  jobOf(): Job {
    return 'forager';
  }

  override step() {
    const flier = this.members[this.n % 2]!;
    if (!flier.isOnFeet) return;
    const [x, y, z, radius] = ringAt(this.game.world, 'relay', this.n, this.course);
    if (flier.distanceSquaredTo({ x, y, z }) >= radius * radius) return;
    if (this.n === 0 && this.isTimed) {
      this.ttl = RELAY.seconds;
      this.startedAt = this.game.tick;
    }
    this.n++;
    if (this.isDone && this.isTimed) this.stopClock();
  }

  private get isTimed() {
    return !this.chapter;
  }

  /** The best time belongs to the two of them, not to one. */
  private stopClock() {
    const { game } = this;
    const [one, two] = this.members;
    const ms = Math.round(((game.tick - this.startedAt) * 1000) / 30);
    const best = game.bonds.recordRelay(one, two, ms);
    for (const { client } of this.members) client?.event({ t: 'raced', ms, best, two: 1 });
  }

  /** When the time is over, it starts again from the first ring. */
  override review(): boolean {
    if (this.ttl === undefined) return true;
    this.ttl--;
    if (this.ttl > 0) return true;
    this.ttl = undefined;
    this.n = 0;
    for (const { client } of this.members) client?.event({ t: 'late' });
    return true;
  }
}
