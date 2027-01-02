// Way of lights: at night a firefly flies ahead and waits, again and again, until it has led the bees to a flower that is
// full of nectar. A light counts for all who share the task.
import { LIGHTS } from '../../shared/scenes.ts';
import type { Flower } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import { layWay, type Place } from '../game/open-air.ts';
import { canLandOn, findFlower, isOnFlower, startOf } from './flowers.ts';
import { type Assignment, Scene, type Setting } from './types.ts';

/** The flower is so far away from the bee, or from the entrance as long as the bee is still inside, in cm. */
const DISTANCE = [260, 420] as const;
/** Experience for a light. */
const XP = 1;

export class Lights extends Scene {
  readonly k = 'lights';
  private readonly flower: Flower | null;
  private readonly lights: readonly Place[];

  constructor(setting: Setting) {
    super(setting);
    const { game, worker } = setting;
    const flower = findFlower(game, worker, DISTANCE, (one) => canLandOn(game, one));
    this.flower = flower;
    this.lights = flower
      ? layWay(game.world, game.rng, startOf(game, worker), [flower.x, flower.y, flower.z], LIGHTS.lights)
      : [];
  }

  /** The light that burns right now. None: all of them have been reached. */
  private get light(): Place | undefined {
    return this.lights[this.done];
  }

  override step() {
    const { flower, light, game } = this;
    if (!flower) return;
    const first = this.workers.find((worker) => (light ? isAt(worker, light) : isOnFlower(worker, flower)));
    if (!first) return;
    if (light) this.tell('lit', { id: first.id, n: this.done + 1 });
    else {
      game.flora.fill(flower.id);
      this.tell('bloomed', { id: first.id });
    }
    game.gain(first, 'forager', XP);
    this.count(first);
  }

  /** The flower can close while they are on their way. */
  override review(): boolean {
    return !!this.flower && !!this.game.world.open[this.flower.species];
  }

  partOf(): Assignment {
    const { flower, light } = this;
    if (light) return { part: 'follow', at: [...light, LIGHTS.reach] };
    return { part: 'land', at: flower ? [flower.x, flower.y, flower.z, flower.radius] : undefined };
  }
}

const isAt = (worker: Entity, [x, y, z]: Place) =>
  worker.isOnFeet && worker.distanceSquaredTo({ x, y, z }) < LIGHTS.reach ** 2;
