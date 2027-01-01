// The goals of the week as the server has told them, see shared/goals.ts.
import type { Goal } from '../../../shared/goals.ts';
import type { Net } from '../net/net.ts';

export class Goals {
  /** Empty until the lessons are finished. */
  own: Goal[] = [];
  /** Points that goals have brought to the lineage so far. */
  won = 0;
  /** When the next ones begin, in ms since 1970. */
  endsAt = 0;

  constructor(net: Net) {
    net.listen('welcome', () => {
      this.own = [];
    });
    net.listen('goals', ({ own, won, left }) => {
      this.own = own;
      this.won = won;
      this.endsAt = Date.now() + left * 1000;
    });
  }

  get secondsLeft() {
    return Math.max(0, (this.endsAt - Date.now()) / 1000);
  }
}
