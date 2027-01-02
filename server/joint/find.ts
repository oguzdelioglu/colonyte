// Found by a dance: one of the two knows flowers and dances, the other one reads the dance. Then both harvest there.
import { FIND } from '../../shared/joint.ts';
import { gatheringObstacle } from '../duty/conditions.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { Danced, knownYield } from './danced.ts';
import { type Assignment, isGathering, isLoaded, SEATS, type Seat } from './types.ts';

export class Find extends Danced {
  readonly k = 'find';
  private readonly harvest: [number, number] = [0, 0];

  static obstacle(game: Game, one: Entity, two: Entity) {
    return gatheringObstacle(game) ?? (knownYield(one) + knownYield(two) > 0 ? null : 'place');
  }

  override onDeed(seat: Seat, deed: string, amount: number) {
    super.onDeed(seat, deed, amount);
    if (!isGathering(deed) || !this.isThere(seat)) return;
    this.harvest[seat] = Math.min(FIND.each, this.harvest[seat] + amount);
    this.countProgress();
  }

  override review(): boolean {
    for (const seat of SEATS) if (this.isThere(seat) && isLoaded(this.members[seat])) this.harvest[seat] = FIND.each;
    return super.review();
  }

  protected shareOf(seat: Seat) {
    return this.harvest[seat] / FIND.each;
  }

  protected workOf(seat: Seat): Assignment | null {
    return this.harvest[seat] < FIND.each ? { part: 'gather', at: this.at } : null;
  }
}
