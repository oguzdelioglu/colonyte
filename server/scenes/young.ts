// First flight of three young bees: they follow whoever leads them through the rings and home again. Now and then one of them
// strays and has to be fetched back. A ring counts only when nobody is missing.
import { ringAt } from '../../shared/rings.ts';
import { YOUNG } from '../../shared/scenes.ts';
import type { At } from '../duty/types.ts';
import type { Entity } from '../entity.ts';
import { Brood, hatchlings } from '../game/brood.ts';
import { type Assignment, Scene, type Setting } from './types.ts';

/** They come out when somebody waits for them so far in front of the entrance, and so near that place, in cm. */
const MEETING = { ahead: 34, radius: 24 } as const;
/** Experience for a ring, and for fetching one back. */
const XP = 1;

const straysAfter: readonly number[] = YOUNG.straysAfter;

export class Young extends Scene {
  readonly k = 'young';
  private brood: Brood | null = null;
  /** Whoever flies ahead. */
  private leader: Entity;

  constructor(setting: Setting) {
    super(setting);
    this.leader = setting.worker;
  }

  private get next(): At {
    return ringAt(this.game.world, this.k, this.done);
  }

  private get meetingPlace(): At {
    return [...this.game.world.gate(MEETING.ahead), MEETING.radius];
  }

  /** All of them are there. */
  private get isComplete(): boolean {
    return !!this.brood && !this.brood.stray && this.brood.areNear(this.leader, YOUNG.near);
  }

  override step() {
    const { brood } = this;
    if (!brood) {
      this.setOut();
      return;
    }
    this.replaceLeader(brood);
    if (brood.stray) this.fetch(brood, brood.stray);
    else if (this.isComplete && isAt(this.leader, this.next)) this.passRing(brood);
  }

  private setOut() {
    const first = this.workers.find((worker) => isAt(worker, this.meetingPlace));
    if (!first) return;
    this.leader = first;
    this.brood = new Brood(this.game, first, hatchlings(this.game, YOUNG.bees));
  }

  /** When the one they follow is gone, they follow another one. */
  private replaceLeader(brood: Brood) {
    if (this.leader.isOnFeet && this.workers.includes(this.leader)) return;
    const other = this.workers.find(({ isOnFeet }) => isOnFeet);
    if (!other) return;
    this.leader = other;
    brood.follow(other);
  }

  private fetch(brood: Brood, stray: Entity) {
    const finder = this.workers.find((worker) => stray.distanceSquaredTo(worker.body) < YOUNG.touch ** 2);
    if (!finder) return;
    brood.fetch();
    this.game.gain(finder, 'nurse', XP);
    this.tell('fetched', { id: stray.id });
  }

  private passRing(brood: Brood) {
    const passed = this.done + 1;
    this.game.gain(this.leader, 'nurse', XP);
    this.count(this.leader);
    const stray = straysAfter.includes(passed) ? brood.loseOne(this.leader) : null;
    if (stray) this.tell('strayed', { id: stray.id });
  }

  /** Nobody is left who could be led. */
  override review(): boolean {
    return !this.brood || this.brood.present.length > 0;
  }

  partOf(worker: Entity): Assignment {
    if (!this.brood) return { part: 'meet', at: this.meetingPlace };
    const { stray } = this.brood;
    if (stray) return { part: 'fetch', foe: stray };
    if (worker !== this.leader) return { part: 'escort', at: this.next };
    return { part: this.isComplete ? 'lead' : 'pause', at: this.next };
  }

  /** They go home by themselves. */
  override end() {
    this.brood?.dismiss();
  }
}

const isAt = (worker: Entity, [x, y, z, radius]: At) =>
  worker.isOnFeet && worker.inside < 0.5 && worker.distanceSquaredTo({ x, y, z }) < radius * radius;
