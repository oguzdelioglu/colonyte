// A swarm of dragonflies hunts over one of the fields.
import { Kind } from '../../shared/constants.ts';
import { AREAS } from '../../shared/wild.ts';
import type { Game } from '../game.ts';
import { Zone } from '../zones.ts';
import { type Deed, isFlyingWeather, MeadowEvent } from './types.ts';

const FIELDS: readonly number[] = [Zone.clover, Zone.lavender, Zone.poppy, Zone.daisy];
const MOST_DRAGONFLIES = 6;
/** They hunt within this distance of the middle of the field, and start on a circle around it (cm). */
const HUNTING_RADIUS = 190;
const START_RADIUS = 170;

export class Dragonflies extends MeadowEvent {
  readonly k = 'swarm';
  readonly seconds = 130;

  static isPossible(game: Game) {
    return isFlyingWeather(game);
  }

  override begin(helpers: number) {
    const { world, rng } = this.game;
    this.goal = 3 + 2 * helpers;
    this.zone = rng.pick(FIELDS);
    const { x, z } = AREAS[this.zone]!;
    this.at = [x, world.height(x, z) + 22, z, HUNTING_RADIUS];
    for (let i = 0; i < Math.min(MOST_DRAGONFLIES, 2 + helpers); i++) this.send();
  }

  override counts(deed: Deed, target: number) {
    return target === Kind.dragonfly && (deed === 'kill' || deed === 'dodge');
  }

  private send() {
    const { wild, rng } = this.game;
    const dragonfly = wild.spawn(Kind.dragonfly, this.zone, true);
    if (!dragonfly) return;
    const [x, y, z] = this.at;
    dragonfly.homeX = x;
    dragonfly.homeZ = z;
    const angle = rng.range(0, 6.28);
    Object.assign(dragonfly.animal.body, {
      x: x + Math.cos(angle) * START_RADIUS,
      z: z + Math.sin(angle) * START_RADIUS,
      y: y + 26,
    });
  }
}
