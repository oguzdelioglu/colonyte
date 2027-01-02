// A young bee on its first flight. It flies where the one it follows was a moment ago, and hovers when it has strayed. When
// the flight is over, it goes home.
import { Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { HIVE } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Brain } from './brain.ts';

export interface Outing {
  leader: Entity;
  /** how far behind the leader, in ticks */
  delay: number;
  /** where it has strayed to */
  spot: readonly [number, number, number] | null;
}

/** It hurries when it is farther behind than this, in cm. */
const HURRY_DISTANCE = 16;
/** How far it sways from side to side, and up and down, in cm. So that the young ones do not fly in one line. */
const SWAY = { follow: 5, hover: 2.5 } as const;
/** Height above a leader who has landed, in cm. */
const ABOVE_LANDED = 9;

export function flyAlong(brain: Brain) {
  const { game, entity: bee, outing } = brain;
  if (!outing) {
    if (brain.landOnComb(brain.side, game.world.hiveY + 4, HIVE.z)) game.remove(bee);
    return;
  }
  if (!brain.leaveHive()) return;
  if (bee.body.mode === Mode.walk) {
    brain.rise();
    return;
  }
  const { leader, delay, spot } = outing;
  const phase = game.time * 2.3 + bee.id * 1.9;
  const sway = spot ? SWAY.hover : SWAY.follow;
  const [x, y, z] = spot ?? leader.positionAt(game.tick - delay, game.tick);
  const above = !spot && leader.body.mode === Mode.walk ? ABOVE_LANDED : 1;
  const distance = brain.fly(
    x + Math.sin(phase) * sway,
    y + above + Math.sin(phase * 1.3) * sway * 0.6,
    z + Math.cos(phase * 0.8) * sway,
    1,
    !spot,
    10,
  );
  if (distance > HURRY_DISTANCE) bee.input.btn = Button.sprint;
}
