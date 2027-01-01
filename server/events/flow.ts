// A flow of nectar: one field has plenty for a while.
import { Kind } from '../../shared/constants.ts';
import { AREAS, blooms } from '../../shared/wild.ts';
import type { Game } from '../game.ts';
import { FLOWER_FIELDS, Zone } from '../zones.ts';
import { type Deed, isFlyingWeather, MeadowEvent } from './types.ts';

/** A field needs more open flowers than this. */
const MIN_BLOOMS = 20;
/** The first flowers of the year are worth the way as well. */
const FIRST_SEASON = 0.02;

const fieldsInBloom = ({ world }: Game) => FLOWER_FIELDS.filter((zone) => blooms(world, zone).length > MIN_BLOOMS);

export class Flow extends MeadowEvent {
  readonly k = 'flow';
  readonly seconds = 180;
  override readonly job = 'forager';

  static isPossible(game: Game) {
    return isFlyingWeather(game, undefined, FIRST_SEASON) && fieldsInBloom(game).length > 0;
  }

  override begin(helpers: number) {
    const { world, rng, flora, wild } = this.game;
    this.goal = 14 + 12 * helpers;
    const fields = fieldsInBloom(this.game);
    this.zone = fields.length ? rng.pick(fields) : Zone.clover;
    const { x, z, r } = AREAS[this.zone]!;
    this.at = [x, world.height(x, z) + 22, z, r * 0.8];
    flora.boost = this.zone;
    wild.spawn(Kind.crab, this.zone, true);
    wild.spawn(Kind.mantis, this.zone, true);
  }

  override counts(deed: Deed, target: number) {
    return deed === 'sip' && target === this.zone;
  }

  override end() {
    this.game.flora.boost = -1;
  }
}
