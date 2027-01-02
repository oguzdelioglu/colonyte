// A bee that is only there for a task, see ../game/guests.ts. What it does while the task goes on decides the task itself.
import { HIVE } from '../../shared/world.ts';
import { isPlayerNear } from '../wild/placement.ts';
import type { Brain } from './brain.ts';

/** What a guest does, with every thought. */
export type Errand = (brain: Brain, dt: number) => void;

/** What it does while it waits for somebody. */
export const WAITING = 'waiting';

/** Nobody has to see how it disappears among the others, in cm. */
const OUT_OF_SIGHT = 9;

/** Into the hive, where nobody can tell it from the others any more. */
export const goInside: Errand = (brain) => {
  const { game, entity: bee, side } = brain;
  const { x, y, z } = bee.body;
  if (!brain.landOnComb(side, game.world.hiveY + 4, HIVE.z)) return;
  if (isPlayerNear(game, x, y, z, OUT_OF_SIGHT)) brain.wander();
  else game.remove(bee);
};
