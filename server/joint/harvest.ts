// Guarded harvest: one gathers, the other one keeps watch beside it. Half-way a robber comes, which the guard has to drive
// away before the harvest goes on. In an adventure it is more than one, one after the other.
import type { Chapter } from '../../shared/adventures.ts';
import type { Job } from '../../shared/constants.ts';
import { HARVEST } from '../../shared/joint.ts';
import { gatheringObstacle } from '../duty/conditions.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { type Assignment, isGathering, isLoaded, Joint, type Pair, type Seat } from './types.ts';

/** A robber that has not been driven away by then leaves on its own, in seconds. */
const RAID_SECONDS = 40;

const GATHERER: Seat = 0;
const GUARD: Seat = 1;

export class Harvest extends Joint {
  readonly k = 'harvest';
  readonly goal = HARVEST.units;
  private robber: Entity | null = null;
  private raidEndsAt = 0;
  /** robbers that are still to come */
  private raidsLeft: number;
  private stings = 0;

  /** The one with more room gathers. */
  constructor(game: Game, [one, two]: Pair, chapter?: Chapter) {
    const load = ({ nectar, water, pollen }: Entity) => nectar + water + pollen;
    super(game, load(one) <= load(two) ? [one, two] : [two, one], chapter);
    this.raidsLeft = this.raids;
  }

  private get raids() {
    return this.chapter?.raids ?? 1;
  }

  static obstacle(game: Game) {
    return gatheringObstacle(game);
  }

  private get isGuarded() {
    return this.members[GUARD].isOnFeet && this.distance <= HARVEST.near;
  }

  override onDeed(seat: Seat, deed: string, amount: number) {
    if (this.robber) {
      const isHit = this.robber.hitters.get(this.members[GUARD]) === this.game.time;
      if (deed === 'sting' && seat === GUARD && isHit && ++this.stings >= HARVEST.stings) this.endRaid();
      return;
    }
    if (seat === GATHERER && isGathering(deed) && this.isGuarded) this.gather(amount);
  }

  private gather(amount: number) {
    // the raids divide the harvest into equal parts
    const nextRaidAt = (this.goal * (this.raids - this.raidsLeft + 1)) / (this.raids + 1);
    this.n = Math.min(this.raidsLeft ? nextRaidAt : this.goal, this.n + amount);
    if (this.raidsLeft && this.n >= nextRaidAt) this.startRaid();
  }

  private startRaid() {
    this.raidsLeft--;
    this.stings = 0;
    this.robber = this.game.robbers.raid(this.members[GATHERER]);
    this.raidEndsAt = this.game.time + RAID_SECONDS;
  }

  private endRaid() {
    if (this.robber?.bot) this.robber.bot.state = 'escape';
    this.robber = null;
  }

  override review(): boolean {
    const { robber } = this;
    if (robber) {
      const hasLeft = robber.gone || !robber.isOnFeet || robber.bot?.state === 'escape';
      if (hasLeft || this.game.time > this.raidEndsAt) this.endRaid();
    } else if (isLoaded(this.members[GATHERER]) && this.isGuarded) this.gather(this.goal);
    return true;
  }

  partOf(seat: Seat): Assignment {
    if (this.robber) return seat === GUARD ? { part: 'defend', foe: this.robber } : { part: 'hide' };
    if (this.isGuarded) return { part: seat === GUARD ? 'guard' : 'gather' };
    return { part: seat === GUARD ? 'return' : 'alone' };
  }

  override end() {
    super.end();
    this.endRaid();
  }

  jobOf(seat: Seat): Job {
    return seat === GUARD ? 'guard' : 'forager';
  }
}
