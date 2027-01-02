// The bee of an adventure that has not come home: too weak to fly, she sits on a fallen log in the field. When nobody looks
// after her any more, she is gone after a while.
import { Act } from '../../shared/actions.ts';
import { isPlayerNear } from '../wild/placement.ts';
import type { Brain } from './brain.ts';

/** Nobody has to see how she disappears, in cm. */
const OUT_OF_SIGHT = 220;

/** Asleep until she has been fed and warmed. `brain.timer` counts down when the two have left her. */
export function waitForHelp(brain: Brain) {
  const { game, entity: bee } = brain;
  const { x, y, z } = bee.body;
  brain.stop();
  if (bee.act !== Act.feed) bee.setAct(brain.state === 'weak' ? Act.sleep : Act.groom);
  if (brain.timer < 0 && !isPlayerNear(game, x, y, z, OUT_OF_SIGHT)) game.remove(bee);
}
