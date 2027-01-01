// Two players who begin in the same moment go into the game one after the other. Only then does the second one know who is
// there already, and can begin at their side and in their party.
import type { Seat } from '../game/seat.ts';

/** Nobody waits for longer than this: the other one may have lost the connection. */
const LONGEST_WAIT_MS = 4000;

export const otherOf = (seat: Seat): Seat => (seat === 1 ? 2 : 1);

export class Doorway {
  /** The halves whose players are on their way into the game, each with those who wait for that. */
  private readonly entering = new Map<Seat, (() => void)[]>();

  /** A player wants to go in. Resolves when nobody else is on the way any more. */
  async enter(seat: Seat): Promise<void> {
    const ahead = this.entering.get(otherOf(seat));
    if (ahead)
      await new Promise<void>((resolve) => {
        ahead.push(resolve);
        setTimeout(resolve, LONGEST_WAIT_MS);
      });
    if (!this.entering.has(seat)) this.entering.set(seat, []);
  }

  /** The player is in the game, or has turned back. */
  clear(seat: Seat) {
    const waiting = this.entering.get(seat);
    this.entering.delete(seat);
    for (const goOn of waiting ?? []) goOn();
  }
}
