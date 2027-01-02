// Heavy load: a twig blocks the landing board, or the hole of a hollow tree, and it takes two to carry it away. Each of them
// holds one end. Whoever pulls away from the other one gets slow, and loses the end when the two are too far apart. The
// other one cannot get ahead alone, and waits until the end has been caught.
import { Act } from '../../shared/actions.ts';
import type { Job } from '../../shared/constants.ts';
import { CARRY } from '../../shared/joint.ts';
import { loadGoal, loadHandle, RINGS, ringAt } from '../../shared/rings.ts';
import { flightObstacle } from '../duty/conditions.ts';
import type { At } from '../duty/types.ts';
import type { Game } from '../game.ts';
import { type Assignment, isHome, Joint, middleOf, otherSeat, SEATS, type Seat } from './types.ts';

/** Progress: both have it, then one for each ring, and the last one when it is dropped. */
const LIFTED = 1;
const LAST_RING = LIFTED + RINGS.carry!;
/** Somebody pulls away who is this much farther from the other one than the load is long (cm), and moves away this fast. */
const TENSION = { slack: 3, speed: 2 } as const;
/** How quickly the speed follows, per tick. */
const PACE_RESPONSE = 0.12;

export class Carry extends Joint {
  readonly k = 'carry';
  readonly goal = LAST_RING + 1;
  /** who has an end in the hands */
  private readonly hands: [boolean, boolean] = [false, false];
  /** since when the two have been too far apart */
  private strainedSince: number | null = null;

  static obstacle(game: Game) {
    return flightObstacle(game);
  }

  private get isCarried() {
    return this.n >= LIFTED;
  }

  override step() {
    if (this.isCarried) this.carry();
    else this.takeUp();
    this.setPace();
  }

  /** It lies there. Whoever moves away before the other one has come lets go of it. */
  private takeUp() {
    for (const seat of SEATS) this.hands[seat] = this.isNear(seat, this.handleOf(seat), CARRY.reach);
    if (!this.hands.every(Boolean)) return;
    this.n = LIFTED;
    this.tell('lifted');
  }

  private handleOf(seat: Seat) {
    return loadHandle(this.game.world, seat, this.course);
  }

  private carry() {
    for (const seat of SEATS) {
      const member = this.members[seat];
      if (this.hands[seat]) {
        if (!member.isOnFeet || isHome(member)) this.letGo(seat);
        else member.setAct(Act.carry, 0.2);
      } else if (this.hands[otherSeat(seat)] && this.isNear(seat, this.hangingEnd(seat), CARRY.reach)) this.grab(seat);
    }
    if (!this.hands.some(Boolean)) {
      // nobody has it any more: the two begin again with it
      this.n = 0;
      return;
    }
    if (!this.hands.every(Boolean)) return;
    this.watchDistance();
    this.watchWay();
  }

  private grab(seat: Seat) {
    this.hands[seat] = true;
    this.strainedSince = null;
    this.tell('lifted');
  }

  private letGo(seat: Seat) {
    this.hands[seat] = false;
    this.strainedSince = null;
    this.tell('slipped', { id: this.members[seat].id });
  }

  /** The end that `seat` has lost hangs below the other one. */
  private hangingEnd(seat: Seat): [number, number, number] {
    const { x, y, z } = this.members[otherSeat(seat)].body;
    return [x, y - CARRY.hangs, z];
  }

  private isNear(seat: Seat, [x, y, z]: readonly [number, number, number], reach: number) {
    const member = this.members[seat];
    return member.isOnFeet && !isHome(member) && member.distanceSquaredTo({ x, y, z }) < reach * reach;
  }

  /** Where the two have to bring it next. */
  private get next(): At {
    const { world } = this.game;
    return this.n < LAST_RING ? ringAt(world, this.k, this.n - LIFTED, this.course) : loadGoal(world, this.course);
  }

  private watchDistance() {
    const { time } = this.game;
    if (this.distance < CARRY.stretch) {
      this.strainedSince = null;
      return;
    }
    this.strainedSince ??= time;
    if (time - this.strainedSince < CARRY.slip) return;
    // whoever has hurried ahead has to come back for it
    const [x, y, z] = this.next;
    const [one, two] = this.members;
    this.letGo(one.distanceSquaredTo({ x, y, z }) < two.distanceSquaredTo({ x, y, z }) ? 0 : 1);
  }

  /** The middle of the load has to get there. */
  private watchWay() {
    const [x, y, z, radius] = this.next;
    const middle = middleOf(this.members);
    if (Math.hypot(middle.x - x, middle.y - y, middle.z - z) < radius) this.n++;
  }

  // ---- speed ----

  private setPace() {
    for (const seat of SEATS) {
      const member = this.members[seat];
      member.handicap += (this.paceOf(seat) - member.handicap) * PACE_RESPONSE;
    }
  }

  private paceOf(seat: Seat): number {
    if (!this.isCarried || !this.hands[seat]) return 1;
    if (!this.hands[otherSeat(seat)]) return CARRY.alone;
    return this.pullsAway(seat) ? CARRY.tow : CARRY.pace;
  }

  private pullsAway(seat: Seat): boolean {
    const { distance } = this;
    if (distance < CARRY.length + TENSION.slack) return false;
    const { body } = this.members[seat];
    const other = this.members[otherSeat(seat)].body;
    const away = body.vx * (body.x - other.x) + body.vy * (body.y - other.y) + body.vz * (body.z - other.z);
    return away / distance > TENSION.speed;
  }

  partOf(seat: Seat): Assignment {
    if (!this.isCarried) {
      const at: At = [...this.handleOf(seat), CARRY.reach];
      return { part: this.hands[seat] ? 'hold' : 'take', at };
    }
    // the page knows where the other one is, and that the end hangs there
    if (!this.hands[seat]) return { part: 'catch' };
    if (!this.hands[otherSeat(seat)]) return { part: 'hold' };
    return { part: this.n < LAST_RING ? 'bring' : 'drop', at: this.next };
  }

  override end() {
    super.end();
    for (const member of this.members) if (member.act === Act.carry) member.setAct(Act.none);
  }

  jobOf(): Job {
    return 'cleaner';
  }
}
