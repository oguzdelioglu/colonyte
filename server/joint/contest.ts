// What all friendly contests have in common: the two meet at the start, it is counted down, and then each of them counts for
// itself. Nobody is at a disadvantage: both fly as fast as the slower one of them.
import type { Job } from '../../shared/constants.ts';
import { CONTEST, type Contest as ContestName } from '../../shared/joint.ts';
import type { At } from '../duty/types.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { type Assignment, isHome, Joint, otherSeat, type Pair, SEATS, type Seat } from './types.ts';

type Stage = 'meeting' | 'countdown' | 'running' | 'over';

export abstract class Contest extends Joint {
  abstract override readonly k: ContestName;
  protected readonly start: At;
  protected readonly scores: [number, number] = [0, 0];
  private stage: Stage = 'meeting';
  /** Whether both are at the start. */
  private areReady = false;
  /** The countdown waits until the two have read what it is about. */
  private readonly readUntil: number;
  private beginsAt = 0;

  constructor(game: Game, members: Pair, start: At) {
    super(game, members);
    this.start = start;
    this.readUntil = game.time + CONTEST.rules;
  }

  /** What one of the two has to do while it is going on. */
  protected abstract playOf(seat: Seat): Assignment;
  /** In every tick while it is going on. */
  protected abstract play(): void;
  /** It has just begun. */
  protected begin() {}
  /** A factor on the speed of one of them. */
  protected paceOf(_seat: Seat) {
    return 1;
  }

  protected finish() {
    this.stage = 'over';
  }

  override get isDone() {
    return this.stage === 'over';
  }

  protected get isRunning() {
    return this.stage === 'running';
  }

  override progressOf(seat: Seat) {
    return this.scores[seat];
  }

  override rivalOf(seat: Seat) {
    return this.scores[otherSeat(seat)];
  }

  private isAtStart(entity: Entity) {
    const [x, y, z, radius] = this.start;
    return entity.isOnFeet && !isHome(entity) && entity.distanceSquaredTo({ x, y, z }) < radius * radius;
  }

  override step() {
    const { time } = this.game;
    this.areReady = this.stage !== 'running' && this.members.every((member) => this.isAtStart(member));
    if (this.stage === 'meeting' && this.areReady && time >= this.readUntil) {
      this.stage = 'countdown';
      this.beginsAt = time + CONTEST.countdown;
      this.tell('ready', { s: CONTEST.countdown });
    } else if (this.stage === 'countdown' && !this.areReady) {
      this.stage = 'meeting';
      this.tell('halt');
    } else if (this.stage === 'countdown' && time >= this.beginsAt) {
      this.stage = 'running';
      this.tell('go');
      this.begin();
    }
    for (const member of this.members) member.isInLee = this.stage !== 'running' && this.isAtStart(member);
    if (this.stage !== 'running') return;
    this.evenOut();
    this.play();
  }

  /** Wings of different strength must not decide it. */
  private evenOut() {
    const pace = Math.min(...this.members.map(({ ownSpeed }) => ownSpeed));
    for (const seat of SEATS) {
      const member = this.members[seat];
      member.handicap = (pace / member.ownSpeed) * this.paceOf(seat);
    }
  }

  partOf(seat: Seat): Assignment {
    if (this.stage === 'running' || this.stage === 'over') return this.playOf(seat);
    if (this.areReady) return { part: 'ready', at: this.start };
    return { part: this.isAtStart(this.members[seat]) ? 'await' : 'start', at: this.start };
  }

  /** The winner is noted with the bond of the two, and both are told how it stands between them. */
  override conclude() {
    const [one, two] = this.members;
    const [first, second] = this.scores.map(Math.round) as [number, number];
    const winner = first > second ? one : two;
    const wins = this.game.bonds.countContest(one, two, this.k, first === second ? null : winner);
    for (const seat of SEATS) {
      const own = seat === 0;
      Object.assign(this.members[seat].duty!, {
        n: own ? first : second,
        rival: own ? second : first,
        wins: own ? wins : [wins[1], wins[0]],
      });
    }
  }

  jobOf(): Job {
    return 'forager';
  }
}
