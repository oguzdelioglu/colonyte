// Found by a dance: one of the two knows flowers and dances, the other one reads the dance. Then both harvest there.
import { Mode } from '../../shared/actions.ts';
import type { Job } from '../../shared/constants.ts';
import { FIND } from '../../shared/joint.ts';
import { gatheringObstacle } from '../duty/conditions.ts';
import { type Entity, MIN_SITE_YIELD } from '../entity.ts';
import type { Game } from '../game.ts';
import { type Assignment, isGathering, isLoaded, Joint, type Pair, SEATS, type Seat } from './types.ts';

/** From this distance the dance can be read, with some tolerance, in cm. */
const AUDIENCE_DISTANCE = 6;
/** Height of the place above the ground, in cm. */
const PLACE_HEIGHT = 16;
/** Ends of the stages: the dance was read, both are there, the harvest is done. */
const Done = { dancing: 1, flying: 2, gathering: 3 } as const;

const knownYield = ({ site }: Entity) => (site && site.q > MIN_SITE_YIELD ? site.q : 0);

export class Find extends Joint {
  readonly k = 'find';
  readonly goal = Done.gathering;
  private place = { x: 0, z: 0 };
  private readonly hasArrived: [boolean, boolean] = [false, false];
  private readonly harvest: [number, number] = [0, 0];

  /** The first one dances: whoever knows the better place. */
  constructor(game: Game, [one, two]: Pair) {
    super(game, knownYield(one) >= knownYield(two) ? [one, two] : [two, one]);
  }

  static obstacle(game: Game, one: Entity, two: Entity) {
    return gatheringObstacle(game) ?? (knownYield(one) + knownYield(two) > 0 ? null : 'place');
  }

  override onDeed(seat: Seat, deed: string, amount: number) {
    if (this.n < Done.dancing) {
      if (deed === 'follow' && seat === 1) this.readDance();
    } else if (isGathering(deed) && this.isThere(seat)) {
      this.harvest[seat] = Math.min(FIND.each, this.harvest[seat] + amount);
      this.countProgress();
    }
  }

  private readDance() {
    const [dancer] = this.members;
    if (!dancer.site || dancer.body.mode !== Mode.dance || this.distance > AUDIENCE_DISTANCE) return;
    this.n = Math.min(Done.dancing, this.n + 1 / FIND.circuits);
    // what counts is the place that was danced
    const { x, z } = dancer.site;
    this.place = { x, z };
  }

  private isThere(seat: Seat) {
    const { x, z } = this.members[seat].body;
    return Math.hypot(x - this.place.x, z - this.place.z) < FIND.near;
  }

  override review(): boolean {
    if (this.n < Done.dancing) return knownYield(this.members[0]) > 0;
    for (const seat of SEATS) {
      if (!this.isThere(seat)) continue;
      this.hasArrived[seat] = true;
      if (isLoaded(this.members[seat])) this.harvest[seat] = FIND.each;
    }
    this.countProgress();
    return true;
  }

  private countProgress() {
    const arrived = this.hasArrived.filter(Boolean).length;
    const [first, second] = this.harvest;
    this.n = Done.dancing + arrived / 2;
    if (arrived === 2) this.n += (first + second) / (2 * FIND.each);
  }

  partOf(seat: Seat): Assignment {
    if (this.n < Done.dancing) return this.wayHome(seat) ?? { part: seat === 0 ? 'dance' : 'follow' };
    if (this.harvest[seat] >= FIND.each) return { part: 'rest' };
    const { x, z } = this.place;
    const y = this.game.world.height(x, z) + PLACE_HEIGHT;
    return { part: this.hasArrived[seat] ? 'gather' : 'seek', at: [x, y, z, FIND.near / 2] };
  }

  jobOf(): Job {
    return 'forager';
  }
}
