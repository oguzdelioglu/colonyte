// A hive beetle on the comb: it has to be cornered, grabbed and carried out. Everyone who shares the task chases one of their
// own, or helps with the last one.
import { Act, Hint, Mode } from '../../shared/actions.ts';
import { DT, Kind } from '../../shared/constants.ts';
import { BEETLE } from '../../shared/scenes.ts';
import { distanceOnComb } from '../acts/catching.ts';
import { combFace } from '../bots/pilot.ts';
import { isAwayFromHive, wastePlace } from '../duty/places.ts';
import type { Entity } from '../entity.ts';
import { crackNear, startle } from '../wild/beetle.ts';
import type { Beast } from '../wild.ts';
import { Zone } from '../zones.ts';
import { type Assignment, NO_CELL, Scene } from './types.ts';

/** Time until the first one comes out of its crack, and then until the next one, in s. */
const PAUSE = { first: 0.5, next: 2 } as const;
/** The bee wrestles with it for a moment, in s. */
const STRUGGLE_SECONDS = 0.6;
/** Experience for catching it, and for carrying it out. */
const XP = 2;

const isOnComb = ({ body }: Entity) => body.mode === Mode.walk && combFace(body) >= 0;

export class Beetles extends Scene {
  readonly k = 'beetle';
  /** Those that are still free. */
  private beetles: Beast[] = [];
  /** Whoever has one between the jaws. */
  private readonly carriers = new Set<Entity>();
  private untilNext: number = PAUSE.first;

  /** How many are neither outside nor caught. */
  private get missing(): number {
    const { goal = 1 } = this.workers[0]?.duty ?? {};
    return goal - this.done - this.carriers.size;
  }

  override step() {
    this.beetles = this.beetles.filter(({ animal }) => !animal.gone);
    // whoever dies lets go of it
    for (const carrier of this.carriers) if (carrier.gone || carrier.cargo <= 0) this.carriers.delete(carrier);
    for (const worker of this.workers) if (!this.carriers.has(worker)) this.reachFor(worker);
    this.sendNext();
    const arrived = this.workers.find((worker) => this.carriers.has(worker) && isAwayFromHive(worker));
    if (arrived) this.drop(arrived);
  }

  private nearestTo = (worker: Entity): Beast | undefined =>
    [...this.beetles].sort(
      (a, b) => a.animal.distanceSquaredTo(worker.body) - b.animal.distanceSquaredTo(worker.body),
    )[0];

  /** One press, one try: right beside it the bee gets hold of it, and a little farther away it only startles it. */
  private reachFor(worker: Entity) {
    if (worker.usedAt !== this.game.tick) return;
    const beetle = this.nearestTo(worker);
    if (!beetle) return;
    const distance = distanceOnComb(worker, beetle.animal);
    if (distance <= BEETLE.grasp) this.grab(worker, beetle);
    else if (distance <= BEETLE.startled && worker.hint === Hint.none) {
      startle(beetle);
      worker.client?.event({ t: 'scene', e: 'escaped', id: beetle.animal.id });
    }
  }

  private grab(worker: Entity, beetle: Beast) {
    this.game.wild.remove(beetle);
    this.beetles = this.beetles.filter((other) => other !== beetle);
    this.carriers.add(worker);
    this.untilNext = PAUSE.next;
    worker.cargo = 1;
    worker.setAct(Act.struggle, STRUGGLE_SECONDS);
    this.game.gain(worker, 'cleaner', XP);
    this.tell('grabbed', { id: worker.id });
  }

  private drop(worker: Entity) {
    this.carriers.delete(worker);
    worker.cargo = 0;
    this.game.gain(worker, 'cleaner', XP);
    this.count(worker);
  }

  /** There is one for everybody who has free jaws, as long as so many are missing. */
  private sendNext() {
    const hunters = this.workers.filter((worker) => !this.carriers.has(worker) && isOnComb(worker));
    if (this.beetles.length >= Math.min(hunters.length, this.missing)) return;
    this.untilNext -= DT;
    if (this.untilNext > 0) return;
    this.untilNext = PAUSE.next;
    const { body } = hunters[this.beetles.length % hunters.length]!;
    const beetle = this.game.wild.spawn(Kind.beetle, Zone.hive, true, crackNear(this.game, body));
    if (!beetle) return;
    beetle.animal.isGuest = true;
    // it walks in at once
    beetle.stateTimeLeft = 0;
    this.beetles.push(beetle);
  }

  partOf(worker: Entity): Assignment {
    if (this.carriers.has(worker)) return { part: 'carry', at: wastePlace(this.game) };
    const beetle = this.nearestTo(worker);
    if (beetle) return { part: 'chase', foe: beetle.animal, cell: NO_CELL };
    return this.missing > 0 ? { part: 'comb' } : { part: 'watch' };
  }

  override end() {
    for (const beetle of this.beetles) this.game.wild.remove(beetle);
    for (const carrier of this.carriers) carrier.cargo = 0;
  }
}
