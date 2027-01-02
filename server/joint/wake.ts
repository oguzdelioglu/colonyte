// Waking: some bees have strayed from the winter cluster and are numb with cold. One bee alone cannot bring them round: both
// have to warm the same one, shortly after each other.
import type { Job } from '../../shared/constants.ts';
import { WAKE } from '../../shared/joint.ts';
import type { Entity } from '../entity.ts';
import { type Assignment, Joint, otherSeat, SEATS, type Seat } from './types.ts';

/** They stay numb for longer than the task can take, in seconds. */
const NUMB_SECONDS = 600;

export class Wake extends Joint {
  readonly k = 'wake';
  readonly goal = WAKE.bees;
  /** Those who still have to be woken. All of them have strayed at the beginning, and are numb when the two come. */
  private numb: Entity[] = [];
  /** All that have strayed for this task. */
  private readonly strays = new Set<Entity>();
  /** The one that both are led to. */
  private bee: Entity | undefined;
  /** when each of the two has warmed one of them */
  private readonly warmedAt = new Map<Entity, [number, number]>();

  constructor(...setup: ConstructorParameters<typeof Joint>) {
    super(...setup);
    this.review();
  }

  /** The story takes place in the hive, and that is possible at any time. */
  static obstacle() {
    return null;
  }

  private hasWarmed(seat: Seat, bee: Entity) {
    const at = this.warmedAt.get(bee)?.[seat] ?? Number.NEGATIVE_INFINITY;
    return this.game.time - at < WAKE.together;
  }

  /** The two may begin with any of them. Whom one of them has warmed, the other one is led to. */
  override onDeed(seat: Seat, deed: string) {
    const bee = this.game.byId.get(this.members[seat].hintTarget);
    if (deed !== 'thaw' || !bee?.bot?.isNumb) return;
    const times = this.warmedAt.get(bee) ?? [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
    times[seat] = this.game.time;
    this.warmedAt.set(bee, times);
    if (this.hasWarmed(otherSeat(seat), bee)) this.wakeUp(bee);
    else if (!SEATS.some((other) => this.bee && this.hasWarmed(other, this.bee))) this.bee = bee;
  }

  private wakeUp(bee: Entity) {
    bee.bot?.comeRound();
    this.n++;
    this.tell('woken', { id: bee.id, n: this.n });
    this.review();
  }

  /** For one that somebody else has woken, or that is gone, another one strays. */
  override review(): boolean {
    this.numb = this.numb.filter(({ gone, bot }) => !gone && bot?.isNumb);
    while (this.numb.length < this.goal - this.n) {
      const stray = this.game.winter.letOneStray(NUMB_SECONDS, this.strays);
      this.strays.add(stray);
      this.numb.push(stray);
    }
    if (!this.bee?.bot?.isNumb || this.bee.gone) this.bee = this.nearest();
    return true;
  }

  /** The one that is the nearest to the two. */
  private nearest(): Entity | undefined {
    const wayTo = ({ body }: Entity) =>
      this.members.reduce((sum, member) => sum + Math.sqrt(member.distanceSquaredTo(body)), 0);
    return [...this.numb].sort((one, other) => wayTo(one) - wayTo(other))[0];
  }

  partOf(seat: Seat): Assignment {
    const wayHome = this.wayHome(seat);
    if (wayHome || !this.bee) return wayHome ?? { part: 'await' };
    return { part: this.hasWarmed(seat, this.bee) ? 'watch' : 'warm', foe: this.bee };
  }

  /** Those who are still numb come round by themselves. */
  override end() {
    super.end();
    for (const { bot } of this.numb) bot?.comeRound();
  }

  jobOf(): Job {
    return 'nurse';
  }
}
