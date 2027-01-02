// Bees that come one after the other and wait until somebody looks after them: foragers with their load on the comb, and
// visitors at the entrance.
import { Act, type Hint } from '../../shared/actions.ts';
import { DT } from '../../shared/constants.ts';
import { lerp } from '../../shared/rng.ts';
import { type Errand, WAITING } from '../bots/guest.ts';
import type { Entity } from '../entity.ts';
import { hasRoomForGuests } from '../game/guests.ts';
import { Scene } from './types.ts';

/** Seconds between two of them, at the beginning of the task and at its end. */
const PACE = { first: 3.6, last: 2.2 } as const;
/** Whoever has not arrived after so many seconds turns back. */
const TRAVEL_SECONDS = 20;

export interface Visitor {
  bee: Entity;
  /** It has arrived. */
  isWaiting: boolean;
  /** Seconds for the way, and then until it has waited long enough. */
  left: number;
}

export abstract class Reception extends Scene {
  /** What the use key does with them, how long they wait for that (s), and how many wait for nobody in particular. */
  protected abstract readonly work: Hint;
  protected abstract readonly patience: number;
  protected abstract readonly spare: number;
  /** How many have been called so far. */
  protected called = 0;
  /** Those who are on the way and those who wait, in the order in which they have come. */
  protected visitors: Visitor[] = [];
  /** Who looks after whom. */
  private readonly hosts = new Map<Entity, Visitor>();
  private untilNext = 0;

  protected abstract isOnDuty(worker: Entity): boolean;
  /** One more sets out to this host. It gets the state WAITING when it is there. */
  protected abstract call(host: Entity): Entity;
  /** It has waited long enough, or the task is over. */
  protected abstract sendOff(visitor: Visitor, isOver: boolean): void;
  /** Nobody else comes while there is something more important to do. */
  protected get isOpen(): boolean {
    return true;
  }

  override step() {
    for (const visitor of [...this.visitors]) this.wait(visitor);
    for (const worker of this.workers) this.assign(worker);
    this.callNext();
  }

  private wait(visitor: Visitor) {
    const { bee } = visitor;
    visitor.left -= DT;
    if (bee.gone) this.forget(visitor);
    else if (!visitor.isWaiting && bee.bot?.state === WAITING)
      Object.assign(visitor, { isWaiting: true, left: this.patience });
    else if (visitor.left <= 0 && !this.isServed(bee)) this.dismiss(visitor, false);
  }

  /** Somebody is just at work with it: then it can wait a little longer. */
  private isServed = ({ id }: Entity) =>
    this.workers.some(({ hint, hintTarget, work }) => hint === this.work && hintTarget === (id & 65535) && work > 0);

  private forget(visitor: Visitor) {
    this.visitors = this.visitors.filter((other) => other !== visitor);
  }

  private dismiss(visitor: Visitor, isOver: boolean) {
    this.forget(visitor);
    visitor.bee.setAct(Act.none);
    this.sendOff(visitor, isOver);
  }

  protected send({ bot }: Entity, errand: Errand) {
    Object.assign(bot!, { state: 'leaving', errand });
  }

  /** The one with whom the worker has just been busy. It waits no longer. */
  protected takeServed({ hintTarget }: Entity): Visitor | undefined {
    const visitor = this.visitors.find(({ bee }) => (bee.id & 65535) === hintTarget);
    if (!visitor) return undefined;
    this.forget(visitor);
    visitor.bee.setAct(Act.none);
    return visitor;
  }

  protected visitorOf = (worker: Entity) => this.hosts.get(worker);

  protected get waiting(): Entity[] {
    return this.visitors.flatMap(({ bee, isWaiting }) => (isWaiting ? [bee] : []));
  }

  /** Everyone looks after one of them until that one is gone. Then whoever has waited longest is next. */
  private assign(worker: Entity) {
    const visitor = this.hosts.get(worker);
    if (visitor && this.visitors.includes(visitor)) return;
    this.hosts.delete(worker);
    const taken = new Set(this.hosts.values());
    const next = this.visitors.find((one) => one.isWaiting && !taken.has(one));
    if (!next) return;
    this.hosts.set(worker, next);
    worker.client?.event({ t: 'scene', e: 'came', id: next.bee.id });
  }

  /** They come as long as somebody is there to receive them, and not more than are needed. */
  private callNext() {
    const hosts = this.workers.filter((worker) => this.isOnDuty(worker));
    const { goal = 1 } = this.workers[0]?.duty ?? {};
    const most = Math.min(hosts.length + this.spare, goal - this.done);
    this.untilNext -= DT;
    if (!hosts.length || !this.isOpen || this.untilNext > 0) return;
    if (this.visitors.length >= most || !hasRoomForGuests(this.game)) return;
    this.untilNext = lerp(PACE.first, PACE.last, this.done / goal);
    const bee = this.call(hosts[this.called % hosts.length]!);
    this.called++;
    this.visitors.push({ bee, isWaiting: false, left: TRAVEL_SECONDS });
  }

  override end() {
    for (const visitor of this.visitors) this.dismiss(visitor, true);
  }
}
