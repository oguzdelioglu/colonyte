// From mouth to mouth: both fetch nectar. Whoever first has half a crop gives it to the other one on the comb, who stores it.
import type { Job } from '../../shared/constants.ts';
import { MOUTH } from '../../shared/joint.ts';
import { gatheringObstacle } from '../duty/conditions.ts';
import type { Game } from '../game.ts';
import { type Assignment, Joint, otherSeat, type Seat } from './types.ts';

/** With less than this the giver has nothing left to give, or the other one nothing to store. */
const EMPTY = 0.03;
/** Ends of the stages: the crop is half full, the nectar was passed on, it is in the cells. */
const Done = { gathering: 1, giving: 2, storing: 3 } as const;

export class Mouth extends Joint {
  readonly k = 'mouth';
  readonly goal = Done.storing;
  private giver: Seat | null = null;

  static obstacle(game: Game) {
    return gatheringObstacle(game);
  }

  override review(): boolean {
    const { members, giver } = this;
    if (giver !== null) {
      const holder = this.n < Done.giving ? giver : otherSeat(giver);
      // eaten on the way, or given to somebody else: it begins again
      if (members[holder].nectar <= EMPTY) this.giver = null;
    }
    if (this.giver !== null) return true;
    const fuller: Seat = members[0].nectar >= members[1].nectar ? 0 : 1;
    this.n = Math.min(Done.gathering, members[fuller].nectar / MOUTH.crop);
    if (this.n >= Done.gathering) this.giver = fuller;
    return true;
  }

  override onDeed(seat: Seat, deed: string, amount: number) {
    if (this.giver === null) return;
    const isGiver = seat === this.giver;
    if (deed === 'give' && isGiver && this.n < Done.giving) {
      this.n = Math.min(Done.giving, this.n + amount / MOUTH.portion);
    } else if (deed === 'nectar' && !isGiver && this.n >= Done.giving) {
      this.n = Math.min(Done.storing, this.n + amount / MOUTH.levels);
    }
  }

  partOf(seat: Seat): Assignment {
    if (this.giver === null) return { part: 'drink' };
    const isGiver = seat === this.giver;
    if (this.n >= Done.giving) return { part: isGiver ? 'stay' : 'store' };
    return this.wayHome(seat) ?? { part: isGiver ? 'give' : 'take' };
  }

  jobOf(): Job {
    return 'nurse';
  }
}
