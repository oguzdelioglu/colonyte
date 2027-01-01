// A night of wax moths: they get into the hive and soil the cells.
import { Kind } from '../../shared/constants.ts';
import type { Game } from '../game.ts';
import { Zone } from '../zones.ts';
import { type Deed, MeadowEvent, needsMore } from './types.ts';

const MOST_MOTHS = 10;
const FIRST_MOTHS = 5;
const DARK = 0.6;

export class Moths extends MeadowEvent {
  readonly k = 'moths';
  readonly seconds = 150;

  static isPossible({ sky }: Game) {
    const { season } = sky.calendar;
    return sky.night > DARK && season > 0.2 && season < 2.8;
  }

  override begin(helpers: number) {
    this.goal = Math.min(MOST_MOTHS, 3 + helpers);
    for (let i = 0; i < Math.min(FIRST_MOTHS, this.goal); i++) this.send();
  }

  override step() {
    if (needsMore(this, this.game.wild.countAlive(Kind.moth), this.game)) this.send();
  }

  override counts(deed: Deed, target: number) {
    return deed === 'kill' && target === Kind.moth;
  }

  /** After a lost night they stay until they have had enough. */
  override end(isWon: boolean) {
    if (isWon) this.game.wild.sendGuestsAway(Kind.moth);
  }

  private send() {
    this.game.wild.spawn(Kind.moth, Zone.hive, true);
  }
}
