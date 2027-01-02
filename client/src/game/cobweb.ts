// The task "Bee in a web": the threads on which the web hangs shine, and it trembles where the bee pulls at it.
import { placeOnThread, THREAD_ANGLES, type Web } from '../../../shared/world.ts';
import { GOLD } from '../world/effects.ts';
import type { GameClient } from './game.ts';

/** How much the bee pulls at the web: the player in a web of their own pulls with 1. */
const PULL = 0.7;
/** The light at the place where the thread is cut: radius (cm), how much larger it is from afar, and its strength. */
const KNOT = { radius: 1.1, growth: 0.014, strength: 0.75 } as const;

type Point = readonly [x: number, y: number, z: number, ...rest: number[]];

const distanceTo = ([x, y, z]: Point, [a, b, c]: Point) => Math.hypot(x - a, y - b, z - c);

/** The number of the nearest of the places. */
function nearest(places: readonly Point[], to: Point): number {
  const distances = places.map((place) => distanceTo(place, to));
  return distances.indexOf(Math.min(...distances));
}

/** The server names a place beside the thread that is due. */
function dueThread(web: Web, at: Point, cut: readonly number[]): number {
  const left = THREAD_ANGLES.map((_, thread) => thread).filter((thread) => !cut.includes(thread));
  if (!left.length) return -1;
  return left[
    nearest(
      left.map((thread) => placeOnThread(web, thread)),
      at,
    )
  ]!;
}

export class Cobweb {
  private readonly game: GameClient;

  constructor(game: GameClient) {
    this.game = game;
  }

  update() {
    const { guide, world, scene } = this.game;
    const { heldWeb } = scene.critters;
    const { duty } = guide;
    if (duty?.k !== 'cobweb' || !duty.at) {
      heldWeb.hide();
      return;
    }
    const { at, cut = [], guests = [] } = duty;
    const webs = world.webs.map(({ x, y, z }): Point => [x, y, z]);
    const index = nearest(webs, at);
    const due = duty.part === 'cut' ? dueThread(world.webs[index]!, at, cut) : -1;
    heldWeb.show(index, cut, due);
    if (due >= 0) this.drawKnot(placeOnThread(world.webs[index]!, due));
    const captive = this.game.seen(guests[0] ?? -1);
    if (captive) scene.critters.pull = [captive.x, captive.y, captive.z, PULL];
  }

  private drawKnot([x, y, z]: Point) {
    const { effects, cam, time } = this.game;
    const { pos } = cam.cam;
    const radius = KNOT.radius + KNOT.growth * Math.hypot(x - pos.x, y - pos.y, z - pos.z);
    effects.glow(x, y, z, radius, GOLD, KNOT.strength * (0.8 + 0.2 * Math.sin(time * 7)));
  }
}
