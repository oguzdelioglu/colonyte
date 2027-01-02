// Guarded harvest: one gathers, the other one keeps watch beside it. Half-way a robber comes, which the guard has to drive
// away before the harvest goes on.
import type { Job } from '../../shared/constants.ts';
import { HARVEST } from '../../shared/joint.ts';
import { gatheringObstacle } from '../duty/conditions.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { type Assignment, isGathering, isLoaded, Joint, type Pair, type Seat } from './types.ts';

const HALF = HARVEST.units / 2;
/** A robber that has not been driven away by then leaves on its own, in seconds. */
const RAID_SECONDS = 40;

const GATHERER: Seat = 0;
const GUARD: Seat = 1;

export class Harvest extends Joint {
  readonly k = 'harvest';
  readonly goal = HARVEST.units;
  private robber: Entity | null = null;
  private raidEndsAt = 0;
  private wasRaided = false;
  private stings = 0;

  /** The one with more room gathers. */
  constructor(game: Game, [one, two]: Pair) {
    const load = ({ nectar, water, pollen }: Entity) => nectar + water + pollen;
    super(game, load(one) <= load(two) ? [one, two] : [two, one]);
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
    const limit = this.wasRaided ? this.goal : HALF;
    this.n = Math.min(limit, this.n + amount);
    if (this.n >= HALF && !this.wasRaided) this.startRaid();
  }

  private startRaid() {
    this.wasRaided = true;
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
