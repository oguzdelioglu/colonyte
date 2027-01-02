// Work that a single press of the key does, right beside whatever it is about: catching what runs away on the comb, and
// cutting a thread of a web in the air. See scenes/beetle.ts and scenes/cobweb.ts.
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

/** The next thread is offered to a bee that hovers beside it. True when it is within reach. */
export function offerThread(bee: Entity): boolean {
  const { duty } = bee;
  if (duty?.k !== 'cobweb' || duty.part !== 'cut' || !duty.at) return false;
  const [x, y, z, reach] = duty.at;
  if (bee.distanceSquaredTo({ x, y, z }) > reach * reach) return false;
  setHint(bee, Hint.cut, 0);
  return true;
}

/** The scene sees the press by itself. Whoever holds the key all the time has to let go first. */
export function reachOut({ game, entity }: WorkStep) {
  if (entity.usedAt < game.tick) entity.mustRelease = true;
}
