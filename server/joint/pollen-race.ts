// Race for pollen: whoever has gathered more when the time is up has won. What the two gather is weighed at once, so that
// full baskets hold nobody up. At the end both have it in their baskets, together with what they had before.
import { POLLEN_RACE } from '../../shared/joint.ts';
import { gatheringRate } from '../acts/gathering.ts';
import { gatheringObstacle } from '../duty/conditions.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { Contest } from './contest.ts';
import { meetingPoint } from './meeting.ts';
import { type Assignment, type Pair, SEATS, type Seat } from './types.ts';

/** With more than this in the baskets a part of it is laid aside (0..1). */
const HEAVY = 0.75;
const LAID_ASIDE = 0.5;
/** The pages hear of this many grains at a time. */
const REPORTED_GRAINS = 4;

interface Load {
  pollen: number;
  species: number;
  resin: number;
}

/**
 * Experienced bees gather faster, but the flowers give nobody more, and both fly equally fast. The root of their lead makes
 * up for it.
 */
const weightOf = (entity: Entity) => 1 / Math.sqrt(gatheringRate(entity));

export class PollenRace extends Contest {
  readonly k = 'pollenrace';
  readonly goal = POLLEN_RACE.seconds;
  /** what each of them had at the start, and what it has laid aside since then */
  private loads: [Load, Load] | null = null;

  constructor(game: Game, members: Pair) {
    super(game, members, meetingPoint(game, members));
  }

  static obstacle(game: Game) {
    return gatheringObstacle(game);
  }

  override get grain() {
    return REPORTED_GRAINS;
  }

  protected override begin() {
    this.ttl = POLLEN_RACE.seconds;
    this.loads = this.members.map((member) => {
      const { pollen, pollenSp: species, resin } = member;
      member.pollen = 0;
      member.resin = 0;
      return { pollen, species, resin };
    }) as [Load, Load];
  }

  protected play() {
    for (const seat of SEATS) {
      const member = this.members[seat];
      if (member.pollen < HEAVY) continue;
      member.pollen -= LAID_ASIDE;
      this.loads![seat].pollen += LAID_ASIDE;
    }
  }

  override onDeed(seat: Seat, deed: string, amount: number) {
    if (!this.isRunning || deed !== 'gather') return;
    this.scores[seat] += amount * POLLEN_RACE.grains * weightOf(this.members[seat]);
  }

  override review(): boolean {
    if (this.ttl === undefined) return true;
    this.ttl--;
    if (this.ttl <= 0) this.finish();
    return true;
  }

  protected playOf(): Assignment {
    return { part: 'pick' };
  }

  override end() {
    super.end();
    for (const seat of SEATS) if (this.loads) giveBack(this.members[seat], this.loads[seat]);
    this.loads = null;
  }
}

function giveBack(member: Entity, { pollen, species, resin }: Load) {
  if (member.pollen <= 0) member.pollenSp = species;
  member.pollen = Math.min(1, member.pollen + pollen);
  // resin and pollen do not fit into the baskets together
  if (member.pollen <= 0) member.resin = resin;
}
