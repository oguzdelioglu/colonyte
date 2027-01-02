// What runs away on the comb can only be caught right beside it, and only by a press of the key at that moment. See
// scenes/beetle.ts.
import { Hint, Mode } from '../../shared/actions.ts';
import { Surface } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { isOnSideOf } from '../wild/beetle.ts';
import { type Choice, setHint } from './hints.ts';
import type { WorkStep } from './work-step.ts';

/** The key is offered from so near on, and as long as it is not farther away than this, in cm. */
const OFFERED = { from: 2, until: 2.6 } as const;

/** Its distance from somebody who walks on the same side of the comb, in cm. */
export function distanceOnComb({ body }: Entity, other: Entity): number {
  const isThere = body.mode === Mode.walk && body.tag === Surface.comb && isOnSideOf(other.body, body);
  return isThere ? Math.sqrt(other.distanceSquaredTo(body)) : Infinity;
}

/** The beetle of the task comes before all other work on the comb. True when it is within reach. */
export function offerCatch(game: Game, bee: Entity, previous: Choice): boolean {
  const { duty } = bee;
  if (duty?.k !== 'beetle' || duty.part !== 'chase' || !duty.foe) return false;
  const beetle = game.byId.get(duty.foe[0]);
  const reach = previous.hint === Hint.grab ? OFFERED.until : OFFERED.from;
  if (!beetle || distanceOnComb(bee, beetle) > reach) return false;
  setHint(bee, Hint.grab, beetle.id);
  return true;
}

/** The scene sees the press by itself. Whoever holds the key all the time has to let go first. */
export function reachOut({ game, entity }: WorkStep) {
  if (entity.usedAt < game.tick) entity.mustRelease = true;
}
