// Convoy: four young bees fly out for the first time. One of the two flies ahead through the rings, and the other one
// fetches back those that stray. A ring counts only when nobody is missing.
import type { Job } from '../../shared/constants.ts';
import { CONTEST, CONVOY } from '../../shared/joint.ts';
import { RINGS, ringAt } from '../../shared/rings.ts';
import { fledglingObstacle } from '../duty/conditions.ts';
import type { At } from '../duty/types.ts';
import { Brood } from '../game/brood.ts';
import type { Game } from '../game.ts';
import { type Assignment, isHome, Joint, SEATS, type Seat } from './types.ts';

const LEADER: Seat = 0;
const SHEPHERD: Seat = 1;
/** The two meet in front of the entrance, in cm. */
const MEETING_DISTANCE = 34;

const straysAfter: readonly number[] = CONVOY.straysAfter;

export class Convoy extends Joint {
  readonly k = 'convoy';
  readonly goal = RINGS.convoy!;
  private readonly start: At;
  private brood: Brood | null = null;

  constructor(...setup: ConstructorParameters<typeof Joint>) {
    super(...setup);
    this.start = [...this.game.world.gate(MEETING_DISTANCE), CONTEST.start];
  }

  static obstacle(game: Game) {
    return fledglingObstacle(game);
  }

  private isAt(seat: Seat, [x, y, z, radius]: At) {
    const member = this.members[seat];
    return member.isOnFeet && !isHome(member) && member.distanceSquaredTo({ x, y, z }) < radius * radius;
  }

  private get next(): At {
    return ringAt(this.game.world, this.k, this.n);
  }

  /** Everybody is there, and near the one who flies ahead. */
  private get isComplete() {
    return !!this.brood && !this.brood.stray && this.brood.areNear(this.members[LEADER], CONVOY.near);
  }

  override step() {
    const leader = this.members[LEADER];
    if (!this.brood) {
      if (SEATS.every((seat) => this.isAt(seat, this.start))) this.brood = new Brood(this.game, leader, CONVOY.young);
      return;
    }
    const { stray } = this.brood;
    if (stray) {
      const isFetched = stray.distanceSquaredTo(this.members[SHEPHERD].body) < CONVOY.touch ** 2;
      if (!isFetched) return;
      this.brood.fetch();
      this.tell('fetched', { id: stray.id });
    } else if (this.isComplete && this.isAt(LEADER, this.next)) {
      this.n++;
      this.perhapsLoseOne(this.brood);
    }
  }

  private perhapsLoseOne(brood: Brood) {
    if (!straysAfter.includes(this.n)) return;
    const stray = brood.loseOne(this.members[LEADER]);
    if (stray) this.tell('strayed', { id: stray.id });
  }

  /** Nobody is left who could be led. */
  override review(): boolean {
    return !this.brood || this.brood.present.length > 0;
  }

  partOf(seat: Seat): Assignment {
    if (!this.brood) {
      if (!this.isAt(seat, this.start)) return { part: 'meet', at: this.start };
      return { part: 'await', at: this.start };
    }
    if (seat === LEADER) return { part: this.isComplete ? 'lead' : 'pause', at: this.next };
    const { stray } = this.brood;
    return stray ? { part: 'fetch', foe: stray } : { part: 'follow', at: this.next };
  }

  override end() {
    super.end();
    this.brood?.dismiss();
  }

  jobOf(): Job {
    return 'nurse';
  }
}
