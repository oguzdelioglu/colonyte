// Robber bees of another colony come in numbers, see ../bots/robber.ts.
import { ROBBER } from '../../shared/constants.ts';
import type { Game } from '../game.ts';
import { type Deed, MeadowEvent, needsMore } from './types.ts';

const MOST_ROBBERS = 12;
const FIRST_ROBBERS = 3;
/** So many are around at the same time. */
const AT_ONCE = 5;

export class RobberBees extends MeadowEvent {
  readonly k = 'robbers';
  readonly seconds = 150;
  override readonly hasThieves = true;

  static isPossible({ robbers }: Game) {
    return robbers.isRobbingWeather;
  }

  override begin(helpers: number) {
    const { robbers } = this.game;
    this.goal = Math.min(MOST_ROBBERS, 2 + 2 * helpers);
    for (let i = robbers.alive.length; i < Math.min(FIRST_ROBBERS, this.goal); i++) robbers.send();
  }

  override step() {
    const { robbers } = this.game;
    const present = robbers.alive.length;
    if (present < AT_ONCE && needsMore(this, present, this.game)) robbers.send();
  }

  override counts(deed: Deed, target: number) {
    return deed === 'kill' && target === ROBBER;
  }

  override end() {
    this.game.robbers.sendAway();
  }
}
