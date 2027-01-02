// Nectar shift: foragers come home with full crops, one after the other, and somebody has to take their nectar before they
// lose patience. Whoever is not served in time flies off again.
import { Act, Hint } from '../../shared/actions.ts';
import { SHIFT } from '../../shared/scenes.ts';
import { HIVE } from '../../shared/world.ts';
import { hasRoomForLoad } from '../acts/hints.ts';
import { flyOff } from '../bots/departure.ts';
import { type Errand, WAITING } from '../bots/guest.ts';
import { combFace } from '../bots/pilot.ts';
import type { At } from '../duty/types.ts';
import type { Entity } from '../entity.ts';
import { invite } from '../game/guests.ts';
import { Reception, type Visitor } from './reception.ts';
import { type Assignment, NO_CELL } from './types.ts';

/** They land near the entrance, at the lower front of the comb: from the middle of the hive, in cm. */
const LANDING = { y: 5, z: 8, radius: 9 } as const;
/** Whoever stands on the comb within this distance from it is on duty, in cm. */
const ON_DUTY = 24;
/** The side of the comb for somebody who is still on the way. */
const USUAL_SIDE = 2;
/** They begin so far in front of the entrance, in cm. */
const ARRIVAL = [20, 40] as const;

export class Shift extends Reception {
  readonly k = 'shift';
  protected readonly work = Hint.unload;
  protected readonly patience = SHIFT.patience;
  protected readonly spare = 1;

  protected isOnDuty({ body, isOnFeet }: Entity): boolean {
    const y = body.y - this.game.world.hiveY - LANDING.y;
    return isOnFeet && combFace(body) >= 0 && Math.hypot(y, body.z - HIVE.z - LANDING.z) < ON_DUTY;
  }

  protected call({ body }: Entity): Entity {
    const { world, rng } = this.game;
    return invite(this.game, this.id, world.gate(rng.range(...ARRIVAL)), this.queueOn(combFace(body)));
  }

  /** Lands on this side of a comb, and holds out its tongue until somebody comes. */
  private queueOn =
    (side: number): Errand =>
    (brain) => {
      if (!brain.landOnComb(side, this.game.world.hiveY + LANDING.y, HIVE.z + LANDING.z)) return;
      brain.stop();
      brain.state = WAITING;
      brain.entity.setAct(Act.feed);
    };

  protected sendOff({ bee, isWaiting }: Visitor, isOver: boolean) {
    if (isWaiting && !isOver) this.tell('left', { id: bee.id });
    this.send(bee, flyOff);
  }

  override onDeed(worker: Entity, deed: string) {
    const forager = deed === 'unload' ? this.takeServed(worker) : undefined;
    if (!forager) return;
    this.send(forager.bee, flyOff);
    this.count(worker);
  }

  /** On the side of the comb on which the bee is. */
  private placeFor({ body }: Entity): At {
    const { world } = this.game;
    const face = combFace(body);
    const side = face < 0 ? USUAL_SIDE : face;
    const cell = world.nearestCell(side >> 1, side & 1 ? 1 : -1, world.hiveY + LANDING.y, HIVE.z + LANDING.z);
    const [x, y, z] = world.cell(cell) as [number, number, number];
    return [x, y, z, LANDING.radius];
  }

  partOf(worker: Entity): Assignment {
    const { waiting: guests } = this;
    if (!hasRoomForLoad(worker)) return { part: 'store', guests };
    const forager = this.visitorOf(worker);
    if (forager) return { part: 'take', foe: forager.bee, guests, ttl: Math.max(0, forager.left), cell: NO_CELL };
    if (this.isOnDuty(worker)) return { part: 'wait', cell: NO_CELL };
    return { part: 'stand', at: this.placeFor(worker) };
  }
}
