// A bee has not come home. Traces of her scent lead to a stone in the field, where she sits, too weak to fly. Food or warmth
// brings her round, and then she follows home.
import { Act } from '../../shared/actions.ts';
import { DT } from '../../shared/constants.ts';
import { TAU } from '../../shared/rng.ts';
import { STRAY } from '../../shared/scenes.ts';
import { HIVE, Hit, Surface } from '../../shared/world.ts';
import type { At } from '../duty/types.ts';
import type { Entity } from '../entity.ts';
import { Brood } from '../game/brood.ts';
import { leaveBehind, loseBee, recover } from '../game/lost-bee.ts';
import { isNearWeb, layWay, type Place } from '../game/open-air.ts';
import type { Game } from '../game.ts';
import { isPlayerNear } from '../wild/placement.ts';
import { isHarmless, startOf } from './flowers.ts';
import { type Assignment, Scene, type Setting } from './types.ts';

/** The stone is so far away from whoever looks for her, in cm. The way home is not longer than `home`, unless the bee that
 *  looks for her is farther away than that already. */
const DISTANCE = { from: 200, to: 620, home: 800 } as const;
/** Two can sit on a stone of this radius, and nothing is in the way above it, in cm. */
const STONE = { radius: 8, above: 12, room: 7, fromWebs: 120 } as const;
/** Nobody sees how she gets there, in cm. */
const OUT_OF_SIGHT = 90;
/** Whoever has more nectar than this feeds her. The others warm her (0..1). */
const ENOUGH_TO_GIVE = 0.05;
/** She has come home when whoever leads her is so near the entrance, in cm. */
const HOME = { ahead: 30, radius: 40 } as const;
/** Experience for a trace, and for her. */
const XP = { trace: 1, help: 3 } as const;

const surface = new Hit();

export class Stray extends Scene {
  readonly k = 'stray';
  private readonly bee: Entity | null;
  private readonly traces: readonly Place[] = [];
  /** How long each of them has been at the next trace, and how long she has been warmed, in s. */
  private readonly seconds = new Map<Entity, number>();
  private warmth = 0;
  private brood: Brood | null = null;

  constructor(setting: Setting) {
    super(setting);
    const { game, id, worker } = setting;
    const stone = findStone(game, worker);
    if (!stone) {
      this.bee = null;
      return;
    }
    const direction = game.rng.range(0, TAU);
    const [hx, hz] = [Math.cos(direction), Math.sin(direction)];
    this.bee = loseBee(game, { x: stone.x, z: stone.z, surface: Surface.stone, hx, hz });
    this.bee.bot!.scene = id;
    const { x, y, z } = this.bee.body;
    this.traces = layWay(game.world, game.rng, startOf(game, worker), [x, y, z], STRAY.traces);
  }

  override step() {
    const { bee, done } = this;
    if (!bee) return;
    if (done < STRAY.traces) this.smell(this.traces[done]!);
    else if (done === STRAY.traces) this.warm(bee);
    else this.leadHome(bee);
  }

  private smell([x, y, z]: Place) {
    for (const worker of this.workers) {
      const isNear = worker.isOnFeet && worker.distanceSquaredTo({ x, y, z }) < STRAY.near ** 2;
      const seconds = isNear ? (this.seconds.get(worker) ?? 0) + DT : 0;
      this.seconds.set(worker, seconds);
      if (seconds < STRAY.sniff) continue;
      this.seconds.clear();
      this.game.gain(worker, 'forager', XP.trace);
      this.tell('traced', { id: worker.id, n: this.done + 1 });
      this.count(worker);
      return;
    }
  }

  private warm(bee: Entity) {
    const warming = this.workers.filter(
      (worker) => worker.act === Act.shiver && worker.distanceSquaredTo(bee.body) < STRAY.beside ** 2,
    );
    this.warmth += warming.length * DT;
    if (this.warmth >= STRAY.warming) this.help(warming[0]!, bee);
  }

  override onDeed(worker: Entity, deed: string) {
    if (deed === 'give' && this.bee && this.done === STRAY.traces) this.help(worker, this.bee);
  }

  private help(worker: Entity, bee: Entity) {
    recover(bee);
    this.game.gain(worker, 'nurse', XP.help);
    this.tell('helped', { id: bee.id });
    this.count(worker);
  }

  /** She follows whoever is nearest to her. */
  private leadHome(bee: Entity) {
    const [nearest] = [...this.workers].sort((a, b) => a.distanceSquaredTo(bee.body) - b.distanceSquaredTo(bee.body));
    if (!this.brood && nearest) {
      recover(bee);
      this.brood = new Brood(this.game, nearest, [bee]);
    }
    const [x, y, z, radius] = this.home;
    const leader = this.workers.find((worker) => worker.distanceSquaredTo({ x, y, z }) < radius * radius);
    if (!leader || bee.distanceSquaredTo(leader.body) > STRAY.follows ** 2) return;
    this.count(leader);
  }

  private get home(): At {
    return [...this.game.world.gate(HOME.ahead), HOME.radius];
  }

  override review(): boolean {
    const { bee, brood, workers } = this;
    const leader = bee?.bot?.outing?.leader;
    const isLeft = leader && !(leader.isOnFeet && workers.includes(leader));
    if (isLeft && workers[0]) brood?.follow(workers[0]);
    return !!bee && !bee.gone;
  }

  partOf(worker: Entity): Assignment {
    const { bee, done } = this;
    if (!bee) return { part: 'sniff' };
    if (done < STRAY.traces) return { part: 'sniff', at: [...this.traces[done]!, STRAY.near] };
    if (done > STRAY.traces) return { part: 'bring', at: this.home };
    return { part: worker.nectar > ENOUGH_TO_GIVE ? 'feed' : 'warm', foe: bee };
  }

  /** She finds home by herself as soon as she can fly. */
  override end() {
    this.brood?.dismiss();
    if (this.bee) leaveBehind(this.bee);
  }
}

/** A stone that is big enough, at a good distance. When there is none, the nearest one behind that. */
function findStone(game: Game, worker: Entity): { x: number; z: number } | null {
  const { world, rng } = game;
  const [startX, , startZ] = startOf(game, worker);
  const fromHome = (x: number, z: number) => Math.hypot(x - HIVE.x, z - HIVE.z);
  const farthest = Math.max(DISTANCE.home, fromHome(startX, startZ));
  const stones = world.prims.flatMap(({ tag, draw }) => {
    if (tag !== Surface.stone || draw?.type !== 'stone' || Math.min(draw.rx, draw.rz) < STONE.radius) return [];
    const { cx: x, cy, cz: z, ry } = draw;
    const top = cy + ry;
    const isOpen =
      world.water(x, z) < top &&
      !isNearWeb(world, x, z, STONE.fromWebs) &&
      world.nearest(x, top + STONE.above, z, surface).d > STONE.room &&
      !isPlayerNear(game, x, top, z, OUT_OF_SIGHT);
    return isOpen ? [{ x, z, distance: Math.hypot(x - startX, z - startZ) }] : [];
  });
  const isGood = ({ x, z, distance }: (typeof stones)[number]) =>
    distance > DISTANCE.from && fromHome(x, z) < farthest && isHarmless(game, worker, { x, z });
  const suitable = stones.filter(isGood).sort((a, b) => a.distance - b.distance);
  const near = suitable.filter(({ distance }) => distance < DISTANCE.to);
  return near.length ? rng.pick(near) : (suitable[0] ?? null);
}
