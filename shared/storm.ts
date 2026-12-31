// The storm front, a colony event: after a warning a wall of weather closes in on the hive from all sides. It hurts, but
// it never kills. Whoever is in the hive at the end is rewarded, and a load that is delivered in time is worth more.
import { clamp } from './rng.ts';
import { HIVE } from './world/landmarks.ts';

export const STORM = {
  /** Seconds before the front begins to move, while it closes in, and while it stands around the hive. */
  warning: 25,
  closing: 120,
  last: 10,
  /** Radius of the free area around the hive at the beginning and at the end, in cm. */
  far: 3400,
  near: 230,
  /** Health per second that it costs to be outside, and the health it leaves. */
  hurt: 2.5,
  floor: 25,
  /** Factor on the bonus of a flight. */
  haul: 2,
} as const;

export const STORM_SECONDS = STORM.warning + STORM.closing + STORM.last;

/** Radius of the free area around the hive, in cm. */
export function frontRadius(secondsLeft: number): number {
  const moved = clamp((STORM_SECONDS - secondsLeft - STORM.warning) / STORM.closing);
  return STORM.far + (STORM.near - STORM.far) * moved;
}

export const distanceToHive = ({ x, z }: { x: number; z: number }) => Math.hypot(x - HIVE.x, z - HIVE.z);
