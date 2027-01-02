// New field: somewhere in the meadow is a patch of flowers that nobody of the hive has visited yet. No mark leads there, only
// the smell. Whoever finds it flies home and dances, and then everybody knows.
import { SCOUT, SMELLS } from '../../shared/scenes.ts';
import type { Flower } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { canLandOn, findFlower } from './flowers.ts';
import { type Assignment, Scene, type Setting } from './types.ts';

/** It is so far away from the bee, or from the entrance as long as the bee is still inside, in cm. */
const DISTANCE = [250, 650] as const;
/** What is so near one of its flowers belongs to it, in cm, and so many others there are at least. */
const PATCH = { radius: 60, flowers: 7 } as const;
/** The dance tells of so much (see `Site`). */
const YIELD = 9;
/** Experience for finding it. */
const XP = 3;

export class Scout extends Scene {
  readonly k = 'scout';
  private readonly flower: Flower | null;
  /** Whoever has found it. */
  private finder: Entity | null = null;

  constructor(setting: Setting) {
    super(setting);
    const { game, worker } = setting;
    this.flower = findFlower(game, worker, DISTANCE, (one) => canLandOn(game, one) && hasNeighbours(game, one));
  }

  override step() {
    const { flower, finder } = this;
    if (!flower) return;
    if (this.done > 0) {
      // whoever has found it may be gone by now
      if (!finder || !this.workers.includes(finder)) this.remember(this.workers[0]!, flower);
      return;
    }
    const first = this.workers.find((worker) => worker.distanceSquaredTo(flower) < SMELLS.scout.near ** 2);
    if (!first) return;
    this.remember(first, flower);
    for (const { id } of patchOf(this.game, flower)) this.game.flora.fill(id);
    this.game.gain(first, 'forager', XP);
    this.tell('discovered', { id: first.id });
    this.count(first);
  }

  private remember(finder: Entity, { x, z, species }: Flower) {
    this.finder = finder;
    finder.site = { x, z, sp: species, q: YIELD };
  }

  /** In a party anybody who dances tells of it. */
  override onDeed(worker: Entity, deed: string) {
    if (deed === 'dance' && this.done === SCOUT.steps - 1) this.count(worker);
  }

  /** The flowers can close. */
  override review(): boolean {
    return !!this.flower && !!this.game.world.open[this.flower.species];
  }

  partOf(worker: Entity): Assignment {
    const { flower, finder } = this;
    if (!flower) return { part: 'seek' };
    if (this.done < 1) return { part: 'seek', at: [flower.x, flower.y, flower.z, SMELLS.scout.near] };
    if (finder && worker !== finder) return { part: 'watch', foe: finder };
    return { part: worker.inside > 0.5 ? 'dance' : 'home' };
  }
}

/** All open flowers around this one, and itself. */
const patchOf = ({ world }: Game, { x, z }: Flower) =>
  world.flowers.filter((flower) => world.open[flower.species] && Math.hypot(flower.x - x, flower.z - z) < PATCH.radius);
const hasNeighbours = (game: Game, flower: Flower) => patchOf(game, flower).length > PATCH.flowers;
