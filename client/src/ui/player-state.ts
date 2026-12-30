// Questions about the state of the player's bee.
import type { SelfState } from '../../../shared/protocol.ts';

/** Whether a flag of `Flag` is set. */
export const hasFlag = (self: SelfState, flag: number) => !!(self.flags & flag);
