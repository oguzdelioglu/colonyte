// Tag: one of the two has to catch the other one. A touch changes that, and every second in which somebody is not the
// catcher counts for them.
import { Mode } from '../../shared/actions.ts';
import { DT } from '../../shared/constants.ts';
import { TAG } from '../../shared/joint.ts';
import { flightObstacle } from '../duty/conditions.ts';
import type { Game } from '../game.ts';
import { Contest } from './contest.ts';
import { meetingPoint } from './meeting.ts';
import { type Assignment, otherSeat, type Pair, type Seat } from './types.ts';

const FREE_MODES = new Set<number>([Mode.fly, Mode.walk]);

export class Tag extends Contest {
  readonly k = 'tag';
  readonly goal = TAG.seconds;
  private catcher: Seat;
  /** until then nobody can be caught */
  private safeUntil = 0;

  constructor(game: Game, members: Pair) {
    super(game, members, meetingPoint(game, members));
    this.catcher = game.rng.pick([0, 1]) as Seat;
  }

  static obstacle(game: Game) {
    return flightObstacle(game);
  }

  protected override begin() {
    this.ttl = TAG.seconds;
    this.safeUntil = this.game.time + TAG.grace;
  }

  protected override paceOf(seat: Seat) {
    return seat === this.catcher ? TAG.speed : 1;
  }

  private isInField(seat: Seat) {
    const [x, , z] = this.start;
    const { body } = this.members[seat];
    return Math.hypot(body.x - x, body.z - z) < TAG.field;
  }

  protected play() {
    const runner = otherSeat(this.catcher);
    if (this.isInField(runner)) this.scores[runner] = Math.min(this.goal, this.scores[runner] + DT);
    const areFree = this.members.every(({ body }) => FREE_MODES.has(body.mode));
    if (!areFree || this.game.time < this.safeUntil || this.distance > TAG.touch) return;
    this.catcher = runner;
    this.safeUntil = this.game.time + TAG.grace;
    this.tell('caught', { id: this.members[runner].id });
  }

  override review(): boolean {
    if (this.ttl === undefined) return true;
    this.ttl--;
    if (this.ttl <= 0) this.finish();
    return true;
  }

  protected playOf(seat: Seat): Assignment {
    const [x, y, z] = this.start;
    const at: Assignment['at'] = [x, y, z, TAG.field];
    if (seat === this.catcher) return { part: 'chase', at };
    return { part: this.isInField(seat) ? 'flee' : 'outside', at };
  }
}
