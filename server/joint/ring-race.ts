// Ring race side by side: both fly the same course at the same time, and whoever is first through the last ring has won.

import { CONTEST } from '../../shared/joint.ts';
import { RACE_COURSES, RINGS, ringAt } from '../../shared/rings.ts';
import { flightObstacle } from '../duty/conditions.ts';
import type { At } from '../duty/types.ts';
import type { Game } from '../game.ts';
import { Contest } from './contest.ts';
import { type Assignment, type Pair, SEATS, type Seat } from './types.ts';

/** The start lies so far before the first ring, on the way from the entrance, in cm. */
const BEFORE_FIRST_RING = 52;

function startOf({ world }: Game, course: number): At {
  const gate = world.gate(0);
  const [x, y, z] = ringAt(world, 'ringrace', 0, course);
  const way = [x - gate[0], y - gate[1], z - gate[2]] as const;
  const share = 1 - BEFORE_FIRST_RING / Math.hypot(...way);
  return [gate[0] + way[0] * share, gate[1] + way[1] * share, gate[2] + way[2] * share, CONTEST.start];
}

export class RingRace extends Contest {
  readonly k = 'ringrace';
  readonly goal = RINGS.ringrace!;

  constructor(game: Game, members: Pair) {
    const course = game.rng.int(RACE_COURSES);
    super(game, members, startOf(game, course));
    this.course = course;
  }

  static obstacle(game: Game) {
    return flightObstacle(game);
  }

  private ringOf(seat: Seat) {
    return ringAt(this.game.world, this.k, Math.min(this.scores[seat], this.goal - 1), this.course);
  }

  protected play() {
    for (const seat of SEATS) {
      const member = this.members[seat];
      const [x, y, z, radius] = this.ringOf(seat);
      if (member.isOnFeet && member.distanceSquaredTo({ x, y, z }) < radius * radius) this.scores[seat]++;
    }
    if (this.scores.some((rings) => rings >= this.goal)) this.finish();
  }

  protected playOf(seat: Seat): Assignment {
    return { part: 'fly', at: this.ringOf(seat) };
  }
}
