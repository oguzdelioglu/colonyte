// A raid of ants: they climb up the trunk and carry honey away.
import { Kind } from '../../shared/constants.ts';
import type { Game } from '../game.ts';
import { Zone } from '../zones.ts';
import { type Deed, isFlyingWeather, MeadowEvent, needsMore } from './types.ts';

const MOST_ANTS = 16;
const FIRST_ANTS = 8;
/** Ants also march in the dusk. */
const DARKEST = 0.9;

export class Ants extends MeadowEvent {
  readonly k = 'ants';
  readonly seconds = 160;
  override readonly hasThieves = true;

  static isPossible(game: Game) {
    return isFlyingWeather(game, DARKEST);
  }

  override begin(helpers: number) {
    this.goal = Math.min(MOST_ANTS, 4 + 2 * helpers);
    for (let i = 0; i < Math.min(FIRST_ANTS, this.goal); i++) this.send();
  }

  override step() {
    const raiders = this.game.wild.list.filter(
      ({ guest, animal }) => guest && animal.kind === Kind.ant && animal.alive,
    );
    if (needsMore(this, raiders.length, this.game)) this.send();
  }

  override counts(deed: Deed, target: number) {
    return deed === 'kill' && target === Kind.ant;
  }

  private send() {
    this.game.wild.spawn(Kind.ant, Zone.hive, true);
  }
}
