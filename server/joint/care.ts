// Care: the lost bee has been found, and she is exhausted. Whoever first has half a crop feeds her, and the other one warms
// her at the same time.
import { Act } from '../../shared/actions.ts';
import type { Job } from '../../shared/constants.ts';
import { CARE } from '../../shared/joint.ts';
import { gatheringObstacle } from '../duty/conditions.ts';
import type { Entity } from '../entity.ts';
import { findLostBee, leaveBehind, recover } from '../game/lost-bee.ts';
import type { Game } from '../game.ts';
import { type Assignment, Joint, SEATS, type Seat } from './types.ts';

/** With less than this the giver has nothing left to give. */
const EMPTY = 0.03;
/** Progress: one for the nectar, one for the food, one for the warmth. */
const ALL = 3;

export class Care extends Joint {
  readonly k = 'care';
  readonly goal = ALL;
  private readonly bee: Entity;
  private giver: Seat | null = null;
  /** how much of each she has got, 0..1 */
  private nectar = 0;
  private food = 0;
  private warmth = 0;

  constructor(...setup: ConstructorParameters<typeof Joint>) {
    super(...setup);
    this.bee = findLostBee(this.game);
  }

  static obstacle(game: Game) {
    return gatheringObstacle(game);
  }

  /** Once per second. */
  override review(): boolean {
    if (this.giver !== null && this.members[this.giver].nectar <= EMPTY && this.food < 1) this.giver = null;
    if (this.giver === null) this.findGiver();
    else for (const seat of SEATS) if (this.isWarming(seat)) this.warmth = Math.min(1, this.warmth + 1 / CARE.seconds);
    this.count();
    return !this.bee.gone;
  }

  private findGiver() {
    const [one, two] = this.members;
    const fuller: Seat = one.nectar >= two.nectar ? 0 : 1;
    this.nectar = Math.max(this.nectar, Math.min(1, this.members[fuller].nectar / CARE.crop));
    if (this.members[fuller].nectar >= CARE.crop) this.giver = fuller;
  }

  private isWarming(seat: Seat) {
    const member = this.members[seat];
    return member.act === Act.shiver && member.distanceSquaredTo(this.bee.body) < CARE.near ** 2;
  }

  override onDeed(seat: Seat, deed: string, amount: number) {
    if (deed !== 'give' || seat !== this.giver) return;
    this.food = Math.min(1, this.food + amount / CARE.portion);
    this.count();
  }

  private count() {
    this.n = this.nectar + this.food + this.warmth;
  }

  partOf(seat: Seat): Assignment {
    if (this.giver === null) return { part: 'drink' };
    if (seat === this.giver && this.food < 1) return { part: 'feed', foe: this.bee };
    return { part: this.warmth < 1 ? 'warm' : 'watch', foe: this.bee };
  }

  override conclude() {
    recover(this.bee);
  }

  override end() {
    super.end();
    leaveBehind(this.bee);
  }

  jobOf(): Job {
    return 'nurse';
  }
}
