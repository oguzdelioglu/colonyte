// Trail: a bee has not come home. One of the two knows the flowers of her last flight and dances, the other one reads the
// dance. There each of them follows traces of her scent, from one to the next, and both trails end at the same place.
import type { Chapter } from '../../shared/adventures.ts';
import { DT } from '../../shared/constants.ts';
import { TRAIL } from '../../shared/joint.ts';
import { Hit, type World } from '../../shared/world.ts';
import { gatheringObstacle } from '../duty/conditions.ts';
import type { At } from '../duty/types.ts';
import { goodSite } from '../game/dance.ts';
import type { Game } from '../game.ts';
import { DANCER, Danced, knownYield, type Place } from './danced.ts';
import { type Assignment, type Pair, SEATS, type Seat } from './types.ts';

/** A trace floats so far above the ground or the water, and higher where something is in the way, in cm. */
const HEIGHTS = [15, 20, 25, 30, 35, 40, 45] as const;
/** So much room there is around it, in cm. */
export const ROOM = 7;
/** The trails bend by so much from one trace to the next, and by so much more around a bush or a tree, in radians. */
const BEND = 0.5;
const DETOUR = 0.3;
const MOST_DETOURS = 8;

const surface = new Hit();

/** A free place above a point of the ground. Undefined: something is in the way up to the highest one. */
function findRoom(world: World, x: number, z: number): At | undefined {
  const ground = Math.max(world.height(x, z), world.water(x, z));
  const height = HEIGHTS.find((above) => world.nearest(x, ground + above, z, surface).d >= ROOM);
  return height && [x, ground + height, z, TRAIL.near];
}

/** One trace, at this distance from the flowers and in this direction or the next one that is free. */
function layTrace(world: World, flowers: Place, distance: number, direction: number): At {
  const inDirection = (angle: number) => [
    flowers.x + Math.sin(angle) * distance,
    flowers.z + Math.cos(angle) * distance,
  ];
  for (let detours = 0; detours < MOST_DETOURS; detours++) {
    const [x, z] = inDirection(direction + detours * DETOUR) as [number, number];
    const place = findRoom(world, x, z);
    if (place) return place;
  }
  const [x, z] = inDirection(direction) as [number, number];
  return [x, world.height(x, z) + HEIGHTS.at(-1)!, z, TRAIL.near];
}

/** The traces that lead to the flowers from this direction. */
export const layTrail = (world: World, flowers: Place, direction: number): At[] =>
  Array.from({ length: TRAIL.traces }, (_, index) =>
    layTrace(world, flowers, TRAIL.from * (1 - index / TRAIL.traces), direction + index * BEND),
  );

export class Trail extends Danced {
  readonly k = 'trail';
  /** The traces of each of the two, one behind the other. Null: the place is not known yet. */
  private trails: [At[], At[]] | null = null;
  private readonly found: [number, number] = [0, 0];
  /** how long each of them has been at its next trace */
  private readonly seconds: [number, number] = [0, 0];

  constructor(game: Game, members: Pair, chapter?: Chapter) {
    super(game, members, chapter);
    this.remember();
  }

  static obstacle(game: Game) {
    return gatheringObstacle(game);
  }

  /** Whoever dances knows where the lost bee has been. */
  private remember() {
    const dancer = this.members[DANCER];
    if (!knownYield(dancer)) dancer.site = goodSite(this.game);
  }

  override review(): boolean {
    if (!this.isDanceRead) this.remember();
    return super.review();
  }

  override step() {
    for (const seat of SEATS) {
      const trace = this.isThere(seat) ? this.nextTrace(seat) : undefined;
      if (!trace) continue;
      const [x, y, z, reach] = trace;
      const isNear = this.members[seat].distanceSquaredTo({ x, y, z }) < reach * reach;
      this.seconds[seat] = isNear ? this.seconds[seat] + DT : 0;
      if (this.seconds[seat] < TRAIL.sniff) continue;
      this.seconds[seat] = 0;
      this.found[seat]++;
      this.tell('found', { id: this.members[seat].id, n: this.found[seat] });
      this.countProgress();
    }
  }

  private nextTrace(seat: Seat): At | undefined {
    this.trails ??= this.layTrails();
    return this.trails[seat][this.found[seat]];
  }

  /** They begin on opposite sides of the flowers. */
  private layTrails(): [At[], At[]] {
    const { world, rng } = this.game;
    const direction = rng.range(0, Math.PI * 2);
    return [layTrail(world, this.place, direction), layTrail(world, this.place, direction + Math.PI)];
  }

  protected shareOf(seat: Seat) {
    return this.found[seat] / TRAIL.traces;
  }

  protected workOf(seat: Seat): Assignment | null {
    const at = this.nextTrace(seat);
    return at ? { part: 'sniff', at } : null;
  }
}
