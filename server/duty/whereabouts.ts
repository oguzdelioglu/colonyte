// Where the being is that a task is about, and whether the page has to hear of it again.
import type { Entity } from '../entity.ts';
import type { Duty } from './types.ts';

/** Radius of the place where it is, in cm. */
const RADIUS = 20;
/** The page hears of a new place when it is this far from the last one, in cm. */
const MOVED = 6;

/** Who it is, and where. */
export const whereabouts = (foe: Entity | undefined): Pick<Duty, 'at' | 'foe'> =>
  foe ? { at: [foe.body.x, foe.body.y, foe.body.z, RADIUS], foe: [foe.id, foe.foeKind] } : {};

export function hasMoved(before: Duty['at'], after: Duty['at']): boolean {
  if (!before || !after) return before !== after;
  return Math.hypot(before[0] - after[0], before[1] - after[1], before[2] - after[2]) > MOVED;
}
