// A young bee on its first flight. It flies where the one it follows was a moment ago, and hovers when it has strayed. When
// the flight is over, it goes home.
import { Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { HIVE } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Brain } from './brain.ts';

type Place = readonly [x: number, y: number, z: number];

export interface Outing {
  /** Null: the flight is over, and it goes home. */
  leader: Entity | null;
  /** how far behind the leader, in ticks */
  delay: number;
  /** where it has strayed to */
  spot: Place | null;
  /** the hole of its new home. Null: it lives in the hive. */
  home: Place | null;
}

/** It hurries when it is farther behind than this, in cm. */
const HURRY_DISTANCE = 16;
/** How far it sways from side to side, and up and down, in cm. So that the young ones do not fly in one line. */
const SWAY = { follow: 5, hover: 2.5 } as const;
/** Height above a leader who has landed, in cm. */
const ABOVE_LANDED = 9;
/** From here on it flies straight into the hole of its new home, and here it is inside, in cm. */
const HOLE = { ahead: 45, inside: 3.5 } as const;

export function flyAlong(brain: Brain) {
  const { game, entity: bee, outing } = brain;
  if (!outing?.leader) {
    goHome(brain, outing?.home ?? null);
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

/** Once it is at home, it is nobody's concern any more. */
function goHome(brain: Brain, hole: Place | null) {
  const { game, entity: bee } = brain;
  if (!hole) {
    if (brain.landOnComb(brain.side, game.world.hiveY + 4, HIVE.z)) game.remove(bee);
    return;
  }
  if (bee.body.mode === Mode.walk) {
    brain.rise();
    return;
  }
  const isAhead = bee.distanceSquaredTo({ x: hole[0], y: hole[1], z: hole[2] }) < HOLE.ahead ** 2;
  if (brain.fly(...hole, 1, !isAhead, 10) < HOLE.inside) game.remove(bee);
}
