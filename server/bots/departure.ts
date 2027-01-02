// Out of the hive and away for good: a robber with its loot, and a guest whose task is over.
import { Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { HIVE } from '../../shared/world.ts';
import { isPlayerNear } from '../wild/placement.ts';
import type { Brain } from './brain.ts';

/** At this distance from the hive it is gone (cm). Whoever comes from a field disappears unseen, beyond this distance. */
const GONE_DISTANCE = 460;
const OUT_OF_SIGHT = 170;
/** How far away the point is towards which it flies, and how high above the ground (cm). */
const AWAY = { distance: 900, height: 110 } as const;

export function flyOff(brain: Brain) {
  const { game, entity: bee, isRaider: isFromField } = brain;
  const { body, input, id } = bee;
  if (!brain.leaveHive()) return;
  if (body.mode === Mode.walk) {
    brain.rise();
    return;
  }
  // out of a field it simply flies on, away from the hive
  const angle = isFromField ? Math.atan2(body.x - HIVE.x, body.z - HIVE.z) : Math.sin(id * 1.7);
  const [startX, startZ] = isFromField ? [body.x, body.z] : [HIVE.x, HIVE.z];
  brain.fly(
    startX + Math.sin(angle) * AWAY.distance,
    game.world.height(body.x, body.z) + AWAY.height,
    startZ + Math.cos(angle) * AWAY.distance,
  );
  if (bee.energy > 20) input.btn = Button.sprint;
  const isFarFromHive = Math.hypot(body.x - HIVE.x, body.z - HIVE.z) > GONE_DISTANCE;
  const isSeen = isFromField && isPlayerNear(game, body.x, body.y, body.z, OUT_OF_SIGHT);
  if (isFarFromHive && !isSeen) game.remove(bee);
}
