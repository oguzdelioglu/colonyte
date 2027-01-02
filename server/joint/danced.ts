// What the tasks have in common that begin with a dance: one of the two knows a place in the field and dances, the other one
// reads the dance, both fly there, and there each of them has something to do.
import { Mode } from '../../shared/actions.ts';
import type { Chapter } from '../../shared/adventures.ts';
import type { Job } from '../../shared/constants.ts';
import { FIND } from '../../shared/joint.ts';
import type { At } from '../duty/types.ts';
import { type Entity, MIN_SITE_YIELD } from '../entity.ts';
import type { Game } from '../game.ts';
import { type Assignment, Joint, type Pair, SEATS, type Seat } from './types.ts';

/** From this distance the dance can be read, with some tolerance, in cm. */
const AUDIENCE_DISTANCE = 6;
/** A point of the ground. */
export interface Place {
  x: number;
  z: number;
}
/** Height of the place above the ground or the water, in cm. */
const PLACE_HEIGHT = 16;
/** Ends of the stages: the dance was read, both are there, both have done their part. */
const Done = { dancing: 1, flying: 2, working: 3 } as const;

export const DANCER: Seat = 0;
const READER: Seat = 1;

/** How good the flowers are that somebody knows. 0: none. */
export const knownYield = ({ site }: Entity) => (site && site.q > MIN_SITE_YIELD ? site.q : 0);

export abstract class Danced extends Joint {
  readonly goal = Done.working;
  protected place: Place = { x: 0, z: 0 };
  private readonly hasArrived: [boolean, boolean] = [false, false];

  /** The first one dances: whoever knows the better place. */
  constructor(game: Game, [one, two]: Pair, chapter?: Chapter) {
    super(game, knownYield(one) >= knownYield(two) ? [one, two] : [two, one], chapter);
  }

  /** What one of the two has to do at the place. Null: it has done its part. */
  protected abstract workOf(seat: Seat): Assignment | null;
  /** How much of its part it has done, 0..1. */
  protected abstract shareOf(seat: Seat): number;

  override onDeed(seat: Seat, deed: string, _amount: number) {
    if (!this.isDanceRead && deed === 'follow' && seat === READER) this.readDance();
  }

  private readDance() {
    const dancer = this.members[DANCER];
    if (!dancer.site || dancer.body.mode !== Mode.dance || this.distance > AUDIENCE_DISTANCE) return;
    this.n = Math.min(Done.dancing, this.n + 1 / FIND.circuits);
    // what counts is the place that was danced
    const { x, z } = dancer.site;
    this.place = { x, z };
  }

  protected get isDanceRead() {
    return this.n >= Done.dancing;
  }

  protected isThere(seat: Seat) {
    if (!this.isDanceRead) return false;
    const { x, z } = this.members[seat].body;
    return Math.hypot(x - this.place.x, z - this.place.z) < FIND.near;
  }

  override review(): boolean {
    if (!this.isDanceRead) return knownYield(this.members[DANCER]) > 0;
    for (const seat of SEATS) if (this.isThere(seat)) this.hasArrived[seat] = true;
    this.countProgress();
    return true;
  }

  protected countProgress() {
    const arrived = this.hasArrived.filter(Boolean).length;
    this.n = Done.dancing + arrived / 2;
    if (arrived === 2) this.n += (this.shareOf(0) + this.shareOf(1)) / 2;
  }

  partOf(seat: Seat): Assignment {
    if (!this.isDanceRead) return this.wayHome(seat) ?? { part: seat === DANCER ? 'dance' : 'follow' };
    return this.hasArrived[seat] ? (this.workOf(seat) ?? { part: 'rest' }) : { part: 'seek', at: this.at };
  }

  /** The place that was danced. */
  protected get at(): At {
    const { x, z } = this.place;
    const { world } = this.game;
    return [x, Math.max(world.height(x, z), world.water(x, z)) + PLACE_HEIGHT, z, FIND.near / 2];
  }

  jobOf(): Job {
    return 'forager';
  }
}
