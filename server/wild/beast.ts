import type { WildSpec } from '../../shared/wild.ts';
import type { Entity } from '../entity.ts';
import type { Leap } from './mouse.ts';

export type BeastState = 'rest' | 'aim' | 'strike' | 'back' | 'chase' | 'flee' | 'go' | 'steal' | 'enter';

/** An animal of the wild: its body in the world and what it is up to. */
export interface Beast {
  animal: Entity;
  spec: WildSpec;
  zone: number;
  state: BeastState;
  /** Time left for the current state (s); keeps counting below 0. */
  stateTimeLeft: number;
  /** Time until the next attack is possible (s). */
  attackCooldown: number;
  target: Entity | null;
  /** The point it strikes at or walks to. */
  goalX: number;
  goalY: number;
  goalZ: number;
  /** Its home. */
  homeX: number;
  homeY: number;
  homeZ: number;
  /** The flower it sits on, for the moth and the mouse the comb cell it walks to; -1 = none. */
  seat: number;
  /** Came with a world event and leaves with it. */
  guest: boolean;
  /** Time left of its anger after being hurt (s). */
  angerLeft: number;
  /** Angle of the flight (dragonfly), age (moth, s), how often in a row it has looked for food in vain (mouse). */
  phase: number;
  /** Duration of the flight to another flower (mantis, s), time spent at the cell (moth and mouse, s), stolen honey (ant),
   *  how far it has come on its way in or out (mouse), how much of its breath it has used (beetle, 0..1). */
  progress: number;
  /** Mouse: the leap it is in the middle of, and how often it has leapt to another comb because of the stings. */
  leap: Leap | null;
  leaps: number;
}
