// What keeps a bee on the ground. The server decides by these rules whether it can fly, and the page tells the player by
// the same ones what is missing. Cold and rain only delay a take-off: see WET and HEAT.
import { BALL, HEAT, WET } from './constants.ts';

/** In the order in which the player is told: the first one that applies. */
export type Grounding = 'stunned' | 'clung' | 'tired' | 'wet' | 'cold';

/** Rain below this strength wets nobody, 0..1. */
export const DRIZZLE = 0.05;

/** Everything that decides about it. */
export interface FlightCondition {
  energy: number;
  /** temperature of the thorax, °C */
  heat: number;
  /** wetness of the wings, 0..1 */
  wet: number;
  /** bees that cling to a hornet */
  clingers: number;
  isStunned: boolean;
  /** Rain falls, and the insect is not at home. */
  isRaining: boolean;
  isFlying: boolean;
}

/** Wings wetter than this do not carry. Who starts in the rain needs drier ones, or the flight would be over at once. */
export const wettestWings = ({ isRaining, isFlying }: Pick<FlightCondition, 'isRaining' | 'isFlying'>): number =>
  isRaining && !isFlying ? WET.takeoffInRain : WET.grounds;

export const coldestMuscles = ({ isFlying }: Pick<FlightCondition, 'isFlying'>): number =>
  isFlying ? HEAT.sustain : HEAT.takeoff;

/** Why it cannot fly, or null. */
export function groundingOf(insect: FlightCondition): Grounding | null {
  if (insect.isStunned) return 'stunned';
  if (insect.clingers >= BALL.ground) return 'clung';
  if (insect.energy <= 0) return 'tired';
  if (insect.wet >= wettestWings(insect)) return 'wet';
  return insect.heat <= coldestMuscles(insect) ? 'cold' : null;
}

/** Against these it helps to hold the fly key: the insect shivers until it is warm, and shakes the water off. */
export const isShakenOff = (grounding: Grounding | null): boolean => grounding === 'wet' || grounding === 'cold';
