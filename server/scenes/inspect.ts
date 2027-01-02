// At the entrance: bees land on the board and want to get in, and one of them is a robber. Only the smell tells, but it
// cannot stand still like the others. Whoever finds it out has to drive it away.
import { Hint } from '../../shared/actions.ts';
import { INSPECT } from '../../shared/scenes.ts';
import { LANDING_BOARD } from '../../shared/world/landmarks.ts';
import { HIVE } from '../../shared/world.ts';
import { standsAtMouth } from '../acts/choice.ts';
import { flyOff } from '../bots/departure.ts';
import { goInside } from '../bots/guest.ts';
import { attack, slipIn } from '../bots/robber.ts';
import { waitCalmly, waitRestlessly } from '../bots/visitor.ts';
import { boardPlace } from '../duty/places.ts';
import type { Entity } from '../entity.ts';
import { invite } from '../game/guests.ts';
import { Reception, type Visitor } from './reception.ts';
import type { Assignment } from './types.ts';

/** Where they stand on the board: to the side, and in front of its middle, in cm. */
const POSTS = [
  [-8, 4],
  [4, 9],
  [8, 4],
  [-4, 9],
  [0, 5],
] as const;
/** They come from so far in front of the entrance, to one side and above it, in cm. */
const ARRIVAL = { out: [130, 170], aside: 70, up: [5, 40] } as const;
/** Whoever is within this distance from the board is on duty, in cm. */
const ON_DUTY = 60;
/** The baskets of those who come home (0..1). */
const POLLEN = [0.5, 1] as const;
/** It was not prepared for a fight: two stings are enough. After this time it has got away (s). */
const INTRUDER = { hp: 42, flees: 12, seconds: 30 } as const;

export class Inspect extends Reception {
  readonly k = 'inspect';
  protected readonly work = Hint.sniff;
  protected readonly patience = INSPECT.patience;
  protected readonly spare = 2;
  /** The robbers among them, whom nobody has found out yet. */
  private readonly impostors = new Set<Entity>();
  private robberAt = 0;
  /** The one that has been found out, by whom, and how long it can still hold out (s). */
  private intruder: { bee: Entity; finder: Entity; until: number } | null = null;

  protected override get isOpen(): boolean {
    return !this.intruder;
  }

  protected isOnDuty(worker: Entity): boolean {
    const [x, y, z] = boardPlace(this.game);
    return worker.isOnFeet && worker.inside < 0.5 && worker.distanceSquaredTo({ x, y, z }) < ON_DUTY ** 2;
  }

  /** One of each few is a robber, but never the very first. */
  private isRobbersTurn(): boolean {
    const turn = this.called % INSPECT.every;
    const first = this.called ? 0 : 1;
    if (!turn) this.robberAt = first + this.game.rng.int(INSPECT.every - first);
    return turn === this.robberAt;
  }

  protected call(): Entity {
    const { game } = this;
    const { rng, world } = game;
    const [aside, ahead] = POSTS[this.called % POSTS.length]!;
    const post = [HIVE.x + aside, boardPlace(game)[1], HIVE.z + LANDING_BOARD.z + ahead] as const;
    const [x, y, z] = world.gate(rng.range(...ARRIVAL.out));
    const start = [x + rng.range(-ARRIVAL.aside, ARRIVAL.aside), y + rng.range(...ARRIVAL.up), z];
    if (this.isRobbersTurn()) {
      const robber = invite(game, this.id, start, waitRestlessly(post));
      this.impostors.add(robber);
      return robber;
    }
    const bee = invite(game, this.id, start, waitCalmly(post));
    bee.pollen = rng.range(...POLLEN);
    return bee;
  }

  /** Those of the hive get in by themselves in the end. */
  protected sendOff({ bee, isWaiting }: Visitor, isOver: boolean) {
    if (!this.impostors.delete(bee)) this.send(bee, goInside);
    else if (isOver || !isWaiting) this.send(bee, flyOff);
    else {
      slipIn(this.game.robbers.unmask(bee, bee.maxHp));
      this.tell('slipped', { id: bee.id });
    }
  }

  override onDeed(worker: Entity, deed: string) {
    const visitor = deed === 'sniff' ? this.takeServed(worker) : undefined;
    if (!visitor) return;
    const { bee } = visitor;
    if (this.impostors.delete(bee)) {
      attack(this.game.robbers.unmask(bee, INTRUDER.hp), worker);
      this.intruder = { bee, finder: worker, until: this.game.time + INTRUDER.seconds };
      this.tell('robber', { id: bee.id });
      return;
    }
    this.send(bee, goInside);
    this.tell('friendly', { id: bee.id });
    this.count(worker);
  }

  override step() {
    this.watchIntruder();
    super.step();
  }

  /** It counts when the robber has had enough, no matter who has hit it. */
  private watchIntruder() {
    if (!this.intruder) return;
    const { bee, finder, until } = this.intruder;
    const { bot: brain } = bee;
    const isBeaten = bee.gone || !bee.alive || !brain || brain.state === 'escape' || bee.hp < INTRUDER.flees;
    if (!isBeaten && brain.state === 'duel') return;
    if (!isBeaten && finder.isOnFeet && this.game.time < until) {
      attack(brain, finder);
      return;
    }
    this.intruder = null;
    this.tell(isBeaten ? 'driven' : 'slipped', { id: bee.id });
    if (!isBeaten) return;
    if (brain) brain.state = 'escape';
    this.count(this.workers.includes(finder) ? finder : this.workers[0]!);
  }

  partOf(worker: Entity): Assignment {
    if (this.intruder) return { part: 'drive', foe: this.intruder.bee };
    const visitor = this.visitorOf(worker);
    if (visitor) return { part: 'check', foe: visitor.bee, guests: this.waiting };
    const isThere = standsAtMouth(this.game, worker);
    return isThere ? { part: 'wait' } : { part: 'stand', at: boardPlace(this.game) };
  }

  override end() {
    super.end();
    const { bot } = this.intruder?.bee ?? {};
    if (bot) bot.state = 'escape';
  }
}
