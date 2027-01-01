// Questions about the state of the player's bee.
import { DASH } from '../../../shared/constants.ts';
import { Flag, type SelfState } from '../../../shared/protocol.ts';

/** Whether a flag of `Flag` is set. */
export const hasFlag = (self: SelfState, flag: number) => !!(self.flags & flag);

export interface DashState {
  /** So many dashes are possible now, out of `count`. */
  ready: number;
  count: number;
  /** Seconds until the next one, 0 when one is ready. */
  wait: number;
  /** How far all of them are recharged, 0..1. */
  level: number;
}

/** What the time that the dashes still need means for the player. cooldown: as in `Body.dash`. */
export function dashOf(self: SelfState, cooldown: number): DashState {
  const pause = hasFlag(self, Flag.quick) ? DASH.quick : DASH.cool;
  const count = hasFlag(self, Flag.twice) ? 2 : 1;
  return {
    count,
    ready: Math.max(0, Math.floor(count - cooldown / pause)),
    wait: Math.max(0, cooldown - (count - 1) * pause),
    level: 1 - cooldown / (count * pause),
  };
}
