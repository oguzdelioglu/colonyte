// The dart of an attack: the body draws back a little, shoots forward until the sting or the jaws touch, holds on and
// lets go. The server decides about the hit at the same moment (STRIKE).
import { Act } from '../../../shared/actions.ts';
import { STRIKE } from '../../../shared/constants.ts';
import type { AnimInput } from '../bee/animator.ts';
import { clamp, smooth } from '../engine/math.ts';

interface Course {
  /** seconds until the touch, until the body lets go, and until it is back */
  touch: number;
  hold: number;
  back: number;
}
const COURSES: Record<number, Course | undefined> = {
  [Act.sting]: { touch: STRIKE.sting, hold: 0.32, back: 0.56 },
  [Act.bite]: { touch: STRIKE.bite, hold: 0.24, back: 0.4 },
};
/** How far the body draws back before the dart, and the longest dart (cm for a worker bee). */
const WIND_UP = 0.16;
const LONGEST = 1.7;
/** The centres of the two bodies end up this far apart (cm for a worker bee). */
const CONTACT_DISTANCE = 0.95;

export const isAttack = (act: number) => COURSES[act] !== undefined;

/** Position in the dart: 0 at rest, 1 at the opponent, below 0 while drawing back. */
export function dartShare(act: number, seconds: number): number {
  const course = COURSES[act];
  if (!course || seconds > course.back) return 0;
  const { touch, hold, back } = course;
  const start = touch * 0.4;
  const drawnBack = smooth(0, start, seconds) * smooth(touch * 0.8, start, seconds);
  return smooth(start, touch, seconds) * smooth(back, hold, seconds) - drawnBack;
}

/** Shifts the drawn body toward the opponent. size: 1 for a worker bee. */
export function dartAt(input: AnimInput, target: { x: number; y: number; z: number }, size: number, targetSize = 1) {
  const share = dartShare(input.act, input.actT);
  if (!share) return;
  const x = target.x - input.x;
  const y = target.y - input.y;
  const z = target.z - input.z;
  const distance = Math.hypot(x, y, z) || 1;
  const gap = CONTACT_DISTANCE * 0.5 * (size + targetSize);
  const length = share > 0 ? clamp(distance - gap, 0, LONGEST * size) * share : WIND_UP * size * share;
  input.sx += (x / distance) * length;
  input.sy += (y / distance) * length;
  input.sz += (z / distance) * length;
}
