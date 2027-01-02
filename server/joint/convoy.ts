// Convoy: four young bees fly out for the first time. One of the two flies ahead through the rings, and the other one
// fetches back those that stray. A ring counts only when nobody is missing. In an adventure a lost bee follows home from the
// field, or the young ones move into a hollow tree.
import type { Job } from '../../shared/constants.ts';
import { hollowsOf } from '../../shared/hollows.ts';
import { CONTEST, CONVOY } from '../../shared/joint.ts';
import { RINGS, ringAt, STORY_COURSES } from '../../shared/rings.ts';
import { fledglingObstacle } from '../duty/conditions.ts';
import type { At } from '../duty/types.ts';
import type { Entity } from '../entity.ts';
import { Brood, hatchlings } from '../game/brood.ts';
import { findLostBee, leaveBehind, recover } from '../game/lost-bee.ts';
import type { Game } from '../game.ts';
import { type Assignment, isHome, Joint, SEATS, type Seat } from './types.ts';

const LEADER: Seat = 0;
const SHEPHERD: Seat = 1;
/** The two meet in front of the entrance, or above the bee that waits for them, in cm. */
const MEETING_DISTANCE = 34;
const MEETING_HEIGHT = 12;
/** The hollow tree into which the young ones move. Its way is in shared/rings.ts. */
const NEW_HOME = 1;

const straysAfter: readonly number[] = CONVOY.straysAfter;

export class Convoy extends Joint {
  readonly k = 'convoy';
  readonly goal = RINGS.convoy!;
  private readonly start: At;
  private brood: Brood | null = null;
  /** The one that waits in the field to be brought home. */
  private readonly lostBee: Entity | null;

  constructor(...setup: ConstructorParameters<typeof Joint>) {
    super(...setup);
    this.lostBee = this.course === STORY_COURSES.convoyHome ? findLostBee(this.game) : null;
    // the two have looked after her, perhaps days ago
    if (this.lostBee) recover(this.lostBee);
    this.start = [...this.meetingPlace, CONTEST.start];
  }

  private get meetingPlace(): [number, number, number] {
    if (!this.lostBee) return this.game.world.gate(MEETING_DISTANCE);
    const { x, y, z } = this.lostBee.body;
    return [x, y + MEETING_HEIGHT, z];
  }

  static obstacle(game: Game) {
    return fledglingObstacle(game);
  }

  private isAt(seat: Seat, [x, y, z, radius]: At) {
    const member = this.members[seat];
    return member.isOnFeet && !isHome(member) && member.distanceSquaredTo({ x, y, z }) < radius * radius;
  }

  private get next(): At {
    return ringAt(this.game.world, this.k, this.n, this.course);
  }

  /** Everybody is there, and near the one who flies ahead. */
  private get isComplete() {
    return !!this.brood && !this.brood.stray && this.brood.areNear(this.members[LEADER], CONVOY.near);
  }

  override step() {
    if (!this.brood) {
      if (SEATS.every((seat) => this.isAt(seat, this.start))) this.setOut();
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

  private setOut() {
    const { game, lostBee, chapter } = this;
    const followers = lostBee ? [lostBee] : hatchlings(game, chapter?.followers ?? CONVOY.young);
    this.brood = new Brood(game, this.members[LEADER], followers);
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
    if (this.lostBee) leaveBehind(this.lostBee);
    this.brood?.dismiss(this.isDone && this.course === STORY_COURSES.convoyToHollow ? this.newHome : null);
  }

  private get newHome(): [number, number, number] {
    const { x, y, z } = hollowsOf(this.game.world)[NEW_HOME]!;
    return [x, y, z];
  }

  jobOf(): Job {
    return 'nurse';
  }
}
