// Moths at night: they flutter towards the entrance from the meadow, one after the other, and have to be caught before they
// get in. It needs no key. One that gets in walks about on the comb until somebody drives it out.
import { DT, Kind } from '../../shared/constants.ts';
import { MOTHS } from '../../shared/scenes.ts';
import { Hit } from '../../shared/world.ts';
import { touches } from '../combat/targeting.ts';
import { atDoor } from '../duty/places.ts';
import type { At } from '../duty/types.ts';
import type { Entity } from '../entity.ts';
import { sendAway } from '../wild/flutter.ts';
import type { Beast } from '../wild.ts';
import { Zone } from '../zones.ts';
import { type Assignment, Scene } from './types.ts';

/** Time until the first one comes, and then between two of them, in s. */
const PAUSE = { first: 1.5, next: [2.5, 4.5] } as const;
/** They come from so far away (cm), from within this angle to both sides (radians), and so high above the ground (cm). */
const START = { distance: [260, 320], aside: 1.1, height: [45, 75], room: 9 } as const;
const MOST_TRIES = 14;
/** In cm per second: between 20 and 27 seconds until they are there. */
const SPEED = [11.8, 13.2] as const;
/** So near the entrance one gets in, and so long one may take at most, in cm and s. */
const ENTRANCE = { ahead: 6, reach: 8 } as const;
const MOST_SECONDS = 60;
/** Where the guard waits, and how far away from there it may be: for a new one to come, and to go after those that are
 *  there already, in cm. */
const POST = { ahead: 70, radius: 190, field: 480 } as const;
/** More of them are not on the comb at the same time because of this task. */
const MOST_INSIDE = 2;
/** Experience for catching one. */
const XP = 2;

const surface = new Hit();

export class MothHunt extends Scene {
  readonly k = 'mothhunt';
  /** Those on their way in, the next one to arrive first. */
  private moths: Beast[] = [];
  private untilNext: number = PAUSE.first;

  override step() {
    this.moths = this.moths.filter(({ animal }) => !animal.gone);
    for (const moth of this.moths) this.watch(moth);
    this.moths.sort((a, b) => this.wayLeft(a) - this.wayLeft(b));
    this.sendNext();
  }

  private wayLeft = ({ animal: { body }, goalX, goalY, goalZ }: Beast) =>
    Math.hypot(goalX - body.x, goalY - body.y, goalZ - body.z);

  private watch(moth: Beast) {
    const { game } = this;
    const { animal } = moth;
    const catcher = this.workers.find((worker) => touches(game, worker, animal, MOTHS.reach));
    if (catcher) {
      this.release(moth);
      sendAway(moth, catcher.body);
      game.gain(catcher, 'guard', XP);
      this.tell('caught', { id: catcher.id });
      this.count(catcher);
    } else if (this.wayLeft(moth) < ENTRANCE.reach) {
      this.release(moth);
      game.wild.remove(moth);
      const isHive = this.workers.some(({ isBee }) => isBee);
      if (isHive && game.wild.countAlive(Kind.moth) < MOST_INSIDE) game.wild.spawn(Kind.moth, Zone.hive, true);
      this.tell('flewin');
    } else if (moth.stateTimeLeft < -MOST_SECONDS) {
      // it has lost its way
      this.release(moth);
      sendAway(moth, animal.body);
    }
  }

  /** It is nobody's task any more. */
  private release(moth: Beast) {
    this.moths = this.moths.filter((other) => other !== moth);
  }

  /** Everyone who is outside and within so many cm of the place of the guards. */
  private within(radius: number): Entity[] {
    return this.workers.filter((worker) => {
      const [x, y, z] = this.postOf(worker);
      return worker.inside < 0.5 && worker.isOnFeet && worker.distanceSquaredTo({ x, y, z }) < radius * radius;
    });
  }

  private postOf(worker: Entity): At {
    return [...atDoor(this.game, worker, POST.ahead), 40];
  }

  /** One more of them is on its way than there are guards. */
  private sendNext() {
    const { goal = 1 } = this.workers[0]?.duty ?? {};
    const guards = this.within(POST.radius);
    if (!guards.length || this.moths.length >= Math.min(this.workers.length + 1, goal - this.done)) return;
    this.untilNext -= DT;
    if (this.untilNext > 0) return;
    const { rng } = this.game;
    this.untilNext = rng.range(...PAUSE.next);
    const moth = this.game.wild.spawn(Kind.moth, Zone.hive, true, {
      position: this.findStart(guards[0]!),
      normal: [0, 1, 0],
      flower: -1,
      isInAir: true,
    });
    if (!moth) return;
    const [goalX, goalY, goalZ] = atDoor(this.game, guards[0]!, ENTRANCE.ahead);
    Object.assign(moth, { state: 'go', stateTimeLeft: 0, goalX, goalY, goalZ, progress: rng.range(...SPEED) });
    moth.animal.isGuest = true;
    this.moths.push(moth);
  }

  /** Somewhere in the meadow in front of the entrance, from where nothing is in the way. */
  private findStart(guard: Entity): [number, number, number] {
    const { rng, world } = this.game;
    const [doorX, doorY, doorZ] = atDoor(this.game, guard, ENTRANCE.ahead);
    const [aheadX, , aheadZ] = atDoor(this.game, guard, ENTRANCE.ahead + 1);
    const straight = Math.atan2(aheadZ - doorZ, aheadX - doorX);
    let start: [number, number, number] = [doorX, doorY, doorZ];
    for (let tries = 0; tries < MOST_TRIES; tries++) {
      const angle = straight + rng.range(-START.aside, START.aside);
      const distance = rng.range(...START.distance);
      const x = doorX + Math.cos(angle) * distance;
      const z = doorZ + Math.sin(angle) * distance;
      start = [x, world.height(x, z) + rng.range(...START.height), z];
      const isFree = [0, 0.25, 0.5, 0.75].every((share) => {
        const [atX, atZ] = [x + (doorX - x) * share, z + (doorZ - z) * share];
        return world.nearest(atX, start[1] + (doorY - start[1]) * share, atZ, surface).d > START.room;
      });
      if (isFree) break;
    }
    return start;
  }

  /** Everyone goes for another one. */
  partOf(worker: Entity): Assignment {
    const hunters = this.within(POST.field);
    const moth = this.moths[hunters.indexOf(worker) % Math.max(1, this.moths.length)];
    if (!moth) return { part: this.within(POST.radius).includes(worker) ? 'wait' : 'stand', at: this.postOf(worker) };
    const others = this.moths.filter((other) => other !== moth).map(({ animal }) => animal);
    return { part: 'catch', foe: moth.animal, guests: others };
  }

  override end() {
    for (const moth of this.moths) sendAway(moth, moth.animal.body);
  }
}
