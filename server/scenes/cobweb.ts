// A bee hangs in the web of a spider. Whoever wants to free her cuts the four threads on which the web hangs, one press each,
// before the spider is there. When it is faster, another bee hangs in another web.
import { Act, Mode } from '../../shared/actions.ts';
import { DT, Kind } from '../../shared/constants.ts';
import { TAU } from '../../shared/rng.ts';
import { COBWEB } from '../../shared/scenes.ts';
import { Hit, placeInWeb, placeOnThread, type Web } from '../../shared/world.ts';
import { goInside } from '../bots/guest.ts';
import type { Entity } from '../entity.ts';
import { invite } from '../game/guests.ts';
import type { Game } from '../game.ts';
import type { Quarry, Spider } from '../hazards/spiders.ts';
import { isPlayerNear } from '../wild/placement.ts';
import { startOf } from './flowers.ts';
import { type Assignment, Scene, type Setting } from './types.ts';

/** She hangs in the upper half of the web, and the spider begins on the other side: angles and shares of the radius. */
const PLACE = { from: 0.9, to: Math.PI - 0.9, share: 0.5, spider: 0.8 } as const;
/** So much room there is at every thread, in cm: a surface that is nearer pulls down a bee that holds the work key. */
const ROOM = 13;
/** Nobody sees how she gets there, in cm. */
const OUT_OF_SIGHT = 110;
/** A thread that is nearer by less than this does not take the place of the one before, in cm. */
const PREFERENCE = 3;
/** A press counts from a little farther away than it is offered, in cm. */
const TOLERANCE = 1;
/** Everybody works on their own side of the web: whoever goes straight on to the next thread does not fly into it, in cm. */
const IN_FRONT = 3.2;
/** How long the jaws work, in s. */
const CUT_SECONDS = 0.35;
/** What the spider leaves falls to the ground and is gone after so many seconds. */
const FALLEN_SECONDS = 8;
/** Experience for a thread. */
const XP = 1;

const THREADS = Array.from({ length: COBWEB.threads }, (_, thread) => thread);
const surface = new Hit();

/** One bee in one web. */
interface Capture {
  /** the number of the web */
  index: number;
  web: Web;
  /** the bee, and the time that is left */
  quarry: Quarry;
  /** the spider has set out */
  isNoticed: boolean;
}

export class Cobweb extends Scene {
  readonly k = 'cobweb';
  private capture: Capture | null;
  /** The threads that are left, and which of them each worker is going for. */
  private threads: readonly number[];
  private readonly goals = new Map<Entity, number>();

  constructor(setting: Setting) {
    super(setting);
    // some of them may have been cut before the connection was lost
    this.threads = THREADS.slice(this.done);
    this.capture = this.hang(setting.worker);
  }

  /** A bee flies into the nearest web. */
  private hang(worker: Entity): Capture | null {
    const { game } = this;
    const index = findWeb(game, worker);
    if (index === null) return null;
    const web = game.world.webs[index]!;
    const angle = game.rng.range(PLACE.from, PLACE.to);
    const bee = invite(game, this.id, placeInWeb(web, angle, PLACE.share), goInside);
    Object.assign(bee.body, { mode: Mode.held, nx: web.nx, ny: 0, nz: web.nz, hx: 0, hy: 1, hz: 0 });
    bee.setAct(Act.struggle);
    const { animal } = game.hazards.spiders[index]!;
    const [x, y, z] = placeInWeb(web, angle + TAU / 2, PLACE.spider);
    if (animal.alive) Object.assign(animal.body, { x, y, z });
    return { index, web, quarry: { bee, seconds: COBWEB.seconds }, isNoticed: false };
  }

  private spiderOf = ({ index }: Capture): Spider => this.game.hazards.spiders[index]!;

  override step() {
    const { capture } = this;
    if (!capture) return;
    // another spider may have taken over the web
    this.spiderOf(capture).quarry = capture.quarry;
    for (const worker of this.workers) this.cut(worker, capture);
    if (this.threads.length) this.watchSpider(capture);
  }

  /** It sets out when somebody comes. Without a spider there is no hurry. */
  private watchSpider(capture: Capture) {
    const { quarry, web } = capture;
    const isAlive = this.spiderOf(capture).animal.alive;
    capture.isNoticed ||= this.workers.some((worker) => isNear(worker, web));
    if (!capture.isNoticed || !isAlive) {
      this.ttl = undefined;
      return;
    }
    quarry.seconds -= DT;
    this.ttl = Math.max(0, quarry.seconds);
    if (quarry.seconds <= 0) this.lose(capture);
  }

  private cut(worker: Entity, capture: Capture) {
    const thread = this.goals.get(worker);
    if (worker.usedAt !== this.game.tick || worker.body.mode !== Mode.fly || thread === undefined) return;
    const [x, y, z] = placeBeside(capture.web, thread, worker);
    if (worker.distanceSquaredTo({ x, y, z }) > (COBWEB.reach + TOLERANCE) ** 2) return;
    this.threads = this.threads.filter((other) => other !== thread);
    this.goals.clear();
    worker.setAct(Act.bite, CUT_SECONDS);
    this.game.gain(worker, 'guard', XP);
    this.tell('cut', { id: worker.id, n: THREADS.length - this.threads.length });
    if (!this.threads.length) this.free(capture);
    this.count(worker);
  }

  /** The web falls, and she flies home. */
  private free(capture: Capture) {
    this.release();
    this.game.hazards.tear(capture.index);
    this.tell('freed', { id: capture.quarry.bee.id });
  }

  private release() {
    const { capture } = this;
    if (!capture) return;
    this.spiderOf(capture).quarry = null;
    this.capture = null;
    this.ttl = undefined;
    const { bee } = capture.quarry;
    bee.body.mode = Mode.fly;
    bee.setAct(Act.none);
  }

  /** The spider was faster. */
  private lose(capture: Capture) {
    const spider = this.spiderOf(capture);
    spider.quarry = null;
    spider.animal.setAct(Act.bite, 1);
    const { bee } = capture.quarry;
    Object.assign(bee, { hp: 0, downSeconds: FALLEN_SECONDS });
    bee.body.mode = Mode.dead;
    this.tell('taken', { id: bee.id });
    this.goals.clear();
    this.ttl = undefined;
    this.capture = this.hang(this.workers[0]!);
  }

  /** There can be no web any more where somebody is caught. */
  override review(): boolean {
    return !!this.capture;
  }

  partOf(worker: Entity): Assignment {
    const { capture } = this;
    if (!capture) return { part: 'find' };
    const { web, quarry } = capture;
    const guests = [quarry.bee];
    const cut = THREADS.filter((thread) => !this.threads.includes(thread));
    if (!isNear(worker, web)) return { part: 'find', at: [web.x, web.y, web.z, web.r], guests, cut };
    const thread = this.threadFor(worker, web);
    this.goals.set(worker, thread);
    return { part: 'cut', at: [...placeBeside(web, thread, worker), COBWEB.reach], guests, cut };
  }

  /** The nearest one, and not the one that somebody else is going for as long as there are others. */
  private threadFor(worker: Entity, web: Web): number {
    const current = this.goals.get(worker);
    const taken = [...this.goals].filter(([other]) => other !== worker).map(([, thread]) => thread);
    const free = this.threads.filter((thread) => !taken.includes(thread));
    const distanceTo = (thread: number) => {
      const [x, y, z] = placeBeside(web, thread, worker);
      return Math.sqrt(worker.distanceSquaredTo({ x, y, z })) - (thread === current ? PREFERENCE : 0);
    };
    const [nearest] = [...(free.length ? free : this.threads)].sort((a, b) => distanceTo(a) - distanceTo(b));
    return nearest ?? 0;
  }

  /** When nobody comes for her any more, she gets free by herself. */
  override end() {
    this.release();
  }
}

const isNear = (worker: Entity, { x, y, z }: Web) => worker.distanceSquaredTo({ x, y, z }) < COBWEB.near ** 2;

/** Beside a thread, on the side of the web on which the worker is. */
function placeBeside(web: Web, thread: number, { body }: Entity): [x: number, y: number, z: number] {
  const [x, y, z] = placeOnThread(web, thread);
  const isInFront = (body.x - web.x) * web.nx + (body.z - web.z) * web.nz >= 0;
  const distance = isInFront ? IN_FRONT : -IN_FRONT;
  return [x + web.nx * distance, y, z + web.nz * distance];
}

const hasPrey = ({ entities }: Game, index: number) =>
  entities.some(({ web, kind }) => web === index && kind <= Kind.hornet);

/** The nearest web that is whole, holds nobody else, and lets a bee come near all of its threads. */
function findWeb(game: Game, worker: Entity): number | null {
  const { world, hazards } = game;
  const [x, , z] = startOf(game, worker);
  const suitable = world.webs
    .map((web, index) => ({ web, index, distance: Math.hypot(web.x - x, web.z - z) }))
    .filter(({ web, index }) => {
      const isWhole = hazards.broken[index]! <= 0 && !hazards.spiders[index]!.quarry;
      const isSeen = isPlayerNear(game, web.x, web.y, web.z, OUT_OF_SIGHT);
      const hasRoom = THREADS.every((thread) => world.nearest(...placeOnThread(web, thread), surface).d > ROOM);
      return isWhole && !isSeen && hasRoom && !hasPrey(game, index);
    })
    .sort((a, b) => a.distance - b.distance);
  return suitable[0]?.index ?? null;
}
