// A mouse looks for a warm place with food in the cold season. It is far too large to be killed, but enough stings drive
// it away. An entrance that was narrowed with propolis keeps it out.
import { Kind } from '../../shared/constants.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import type { Beast } from '../wild/beast.ts';
import { driveOff } from '../wild/mouse.ts';
import { Zone } from '../zones.ts';
import { type Deed, MeadowEvent } from './types.ts';

/** From late autumn to early spring (season axis 0..4). */
const FROM_SEASON = 2.8;
const UNTIL_SEASON = 0.2;
/** It does not fit through an entrance that is narrowed this far (0..1). */
export const NARROW_ENOUGH = 0.7;
/** With one helper a sting counts in full, with more of them each counts for less. */
const shieldFor = (helpers: number) => 1 / (0.55 + 0.45 * helpers);

export class MouseVisit extends MeadowEvent {
  readonly k = 'mouse';
  readonly seconds = 150;
  override readonly hasThieves = true;
  private mouse: Beast | null = null;

  static isPossible({ sky, colony }: Game) {
    const { season } = sky.calendar;
    return (season > FROM_SEASON || season < UNTIL_SEASON) && colony.gate < NARROW_ENOUGH;
  }

  override begin(helpers: number) {
    this.goal = 100;
    this.mouse = this.game.wild.spawn(Kind.mouse, Zone.hive, true);
    if (this.mouse) this.mouse.animal.shield = shieldFor(helpers);
  }

  override step() {
    const { mouse } = this;
    if (!mouse || this.isFailed) return;
    const { hp, maxHp, body } = mouse.animal;
    this.at = [body.x, body.y, body.z, 0];
    this.n = Math.min(this.goal, Math.round((1 - Math.max(0, hp) / maxHp) * this.goal));
  }

  override take(entity: Entity, deed: Deed, target: number) {
    if (deed === 'hit' && target === Kind.mouse) this.credit(entity, 1);
  }

  override get isFailed() {
    return !this.mouse || this.mouse.animal.gone;
  }

  override end() {
    if (this.mouse && !this.mouse.animal.gone) driveOff(this.mouse);
  }

  override details() {
    return { id: this.mouse?.animal.id ?? 0 };
  }
}
