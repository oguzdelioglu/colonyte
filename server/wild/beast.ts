import type { WildSpec } from '../../shared/wild.ts';
import type { Ent } from '../ent.ts';

export type BeastState = 'rest' | 'aim' | 'strike' | 'back' | 'chase' | 'flee' | 'go' | 'steal';

/** An animal of the wild: its body in the world and what it is up to. */
export interface Beast {
  e: Ent;
  s: WildSpec;
  zone: number;
  st: BeastState;
  /** Time left for the current state (s); keeps counting below 0. */
  t: number;
  /** Time until the next attack is possible (s). */
  cool: number;
  target: Ent | null;
  /** The point it strikes at or walks to. */
  px: number;
  py: number;
  pz: number;
  /** Its home. */
  hx: number;
  hy: number;
  hz: number;
  /** The flower it sits on, for the moth the comb cell it walks to; -1 = none. */
  ref: number;
  /** Came with a world event and leaves with it. */
  guest: boolean;
  /** Time left of its anger after being hurt (s). */
  mad: number;
  /** Angle of the flight (dragonfly), age (moth, s). */
  a: number;
  /** Duration of the flight to another flower (mantis, s), time spent soiling the cell (moth, s), stolen honey (ant). */
  hot: number;
}
