import type { WildSpec } from '../../shared/wild.ts';
import type { Entity } from '../entity.ts';

export type BeastState = 'rest' | 'aim' | 'strike' | 'back' | 'chase' | 'flee' | 'go' | 'steal';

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
  /** The flower it sits on, for the moth the comb cell it walks to; -1 = none. */
  seat: number;
  /** Came with a world event and leaves with it. */
  guest: boolean;
  /** Time left of its anger after being hurt (s). */
  angerLeft: number;
  /** Angle of the flight (dragonfly), age (moth, s). */
  phase: number;
  /** Duration of the flight to another flower (mantis, s), time spent soiling the cell (moth, s), stolen honey (ant). */
  progress: number;
}
