// Threads of the spider webs. Every thread is an instance; the shader spins them one after the other.
import { Rng, TAU } from '../../../../shared/rng.ts';
import type { Web, World } from '../../../../shared/world.ts';
import { type Mesh, mesh } from '../../engine/gl.ts';

const SPOKE_COUNT = 27;

/** Radius of the empty middle, and the distance between the threads of the dense net around it. */
const HUB_RADIUS = 0.35;
const HUB_THREAD_DISTANCE = 0.28;
const HUB_THREAD_COUNT = 4;

/** Kinds of thread: only the spiral is sticky. */
const FRAME_THREAD = 0;
const SPIRAL_THREAD = 1;

/** Share of the pieces of the spiral that are missing. */
const GAP_CHANCE = 0.025;

/** Position in the plane of the web: along it and up, relative to its centre. */
type WebPoint = [number, number];

/** Collects the data of all threads, four numbers per attribute. */
class ThreadList {
  /** start, order in which the thread is spun (0..1), kind */
  readonly starts: number[] = [];
  readonly ends: number[] = [];
  /** centre and radius of the web */
  readonly webs: number[] = [];
  /** normal (x, z), number of the web, random value */
  readonly details: number[] = [];
  private readonly random: Rng;

  constructor(random: Rng) {
    this.random = random;
  }

  add(web: Web, webNumber: number, start: WebPoint, end: WebPoint, order: number, kind: number) {
    this.starts.push(start[0], start[1], order, kind);
    this.ends.push(end[0], end[1], 0, 0);
    this.webs.push(web.x, web.y, web.z, web.r);
    this.details.push(web.nx, web.nz, webNumber, this.random.next());
  }
}

/** Builds the threads of one web. The order of the random numbers decides how it looks. */
class WebSpinner {
  private readonly threads: ThreadList;
  private readonly random: Rng;
  private readonly web: Web;
  private readonly webNumber: number;
  /** direction and length of every spoke */
  private readonly angles: number[];
  private readonly lengths: number[];

  constructor(threads: ThreadList, random: Rng, web: Web, webNumber: number) {
    this.threads = threads;
    this.random = random;
    this.web = web;
    this.webNumber = webNumber;
    this.angles = Array.from(
      { length: SPOKE_COUNT },
      (_, spoke) => ((spoke + random.range(-0.18, 0.18)) / SPOKE_COUNT) * TAU,
    );
    this.lengths = this.angles.map(
      (angle) => web.r * random.range(0.93, 1.05) * (1 + 0.1 * Math.abs(Math.sin(angle * 2.5 + webNumber))),
    );
  }

  spin(groundY: number) {
    this.spinFrame(groundY);
    this.spinSpiral();
    this.spinHub();
  }

  private add(start: WebPoint, end: WebPoint, order: number, kind: number) {
    this.threads.add(this.web, this.webNumber, start, end, order, kind);
  }

  /** Point on a spoke. The middle of the web lies a little higher than the centre of its rim. */
  private pointOn(spoke: number, radius: number): WebPoint {
    const angle = this.angles[spoke]!;
    const middleY = this.web.r * 0.1;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius + middleY * (1 - radius / this.web.r)];
  }

  /** Spokes that go on to a plant or down to the ground, with their length as a multiple of the spoke. */
  private anchors(groundY: number): Map<number, number> {
    const anchors = new Map<number, number>();
    const { web } = this;
    const spokeAt = (angle: number) => Math.round((angle / TAU) * SPOKE_COUNT) % SPOKE_COUNT;
    for (const angle of [0.42, Math.PI - 0.42, Math.PI + 0.42, TAU - 0.42]) {
      const spoke = spokeAt(angle);
      const length = (web.r * 1.5) / Math.abs(Math.cos(this.angles[spoke]!));
      anchors.set(spoke, length / this.lengths[spoke]!);
    }
    const lowest = spokeAt(1.5 * Math.PI);
    const drop = web.y - groundY || (web.r * 1.5) / Math.abs(Math.cos(this.angles[lowest]!));
    anchors.set(lowest, drop / this.lengths[lowest]!);
    return anchors;
  }

  /** Spokes, their anchors and the rim. */
  private spinFrame(groundY: number) {
    const anchors = this.anchors(groundY);
    for (let spoke = 0; spoke < SPOKE_COUNT; spoke++) {
      const angle = this.angles[spoke]!;
      const length = this.lengths[spoke]!;
      const end = this.pointOn(spoke, length);
      const order = this.random.next() * 0.18;
      this.add(this.pointOn(spoke, HUB_RADIUS), end, order, FRAME_THREAD);
      const extension = anchors.get(spoke) ?? 1;
      if (extension > 1) {
        const anchor: WebPoint = [Math.cos(angle) * length * extension, Math.sin(angle) * length * extension];
        this.add(end, anchor, order * 0.3, FRAME_THREAD);
      }
      const next = (spoke + 1) % SPOKE_COUNT;
      this.add(end, this.pointOn(next, this.lengths[next]!), 0.18 + this.random.next() * 0.05, FRAME_THREAD);
    }
  }

  /** The sticky spiral, spun from the outside to the middle. */
  private spinSpiral() {
    const turnCount = Math.round(this.web.r * 2.1);
    const radiusAt = (turn: number, fraction: number, spoke: number) => {
      const share = 0.2 + (0.76 * (turn + fraction)) / turnCount;
      return this.lengths[spoke]! * share * (1 + 0.012 * Math.sin(turn * 7 + spoke * 3));
    };
    for (let turn = 0; turn < turnCount; turn++)
      for (let spoke = 0; spoke < SPOKE_COUNT; spoke++) {
        if (this.random.chance(GAP_CHANCE)) continue;
        const next = (spoke + 1) % SPOKE_COUNT;
        const start = this.pointOn(spoke, radiusAt(turn, spoke / SPOKE_COUNT, spoke));
        const end = this.pointOn(next, radiusAt(turn, (spoke + 1) / SPOKE_COUNT, next));
        const order = 0.25 + (0.75 * (turnCount - turn - spoke / SPOKE_COUNT)) / turnCount;
        this.add(start, end, order, SPIRAL_THREAD);
      }
  }

  /** Dense net in the middle, where the spider sits. */
  private spinHub() {
    for (let ring = 0; ring < HUB_THREAD_COUNT; ring++)
      for (let spoke = 0; spoke < SPOKE_COUNT; spoke++) {
        const radius = HUB_RADIUS + ring * HUB_THREAD_DISTANCE;
        const next = (spoke + 1) % SPOKE_COUNT;
        this.add(this.pointOn(spoke, radius), this.pointOn(next, radius), 0.2, FRAME_THREAD);
      }
  }
}

export function webMesh(world: World): { mesh: Mesh; threadCount: number } {
  const random = new Rng(515);
  const threads = new ThreadList(random);
  world.webs.forEach((web, webNumber) => {
    new WebSpinner(threads, random, web, webNumber).spin(world.height(web.x, web.z));
  });
  const attribute = (data: number[]) => ({ data: new Float32Array(data), size: 4, div: 1 });
  return {
    threadCount: threads.starts.length / 4,
    mesh: mesh({
      0: attribute(threads.starts),
      1: attribute(threads.ends),
      2: attribute(threads.webs),
      3: attribute(threads.details),
    }),
  };
}
