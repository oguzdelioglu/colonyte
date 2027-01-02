// Wing duet: the two stand in the entrance and drive fresh air into the hive, one beat each in turn. A beat counts when the
// key is released in time, and every beat is faster than the one before.
import { Mode } from '../../shared/actions.ts';
import type { Job } from '../../shared/constants.ts';
import { DUET } from '../../shared/joint.ts';
import { LANDING_BOARD } from '../../shared/world/landmarks.ts';
import { isAtMouth } from '../acts/choice.ts';
import { boardObstacle } from '../duty/conditions.ts';
import type { Game } from '../game.ts';
import { type Assignment, Joint, otherSeat, type Seat } from './types.ts';

/** In front of the entrance, in cm. */
const ON_BOARD = 4;

export class Duet extends Joint {
  readonly k = 'duet';
  readonly goal = DUET.beats;
  private turn: Seat = 0;

  static obstacle(game: Game) {
    return boardObstacle(game);
  }

  private isInPlace(seat: Seat) {
    const member = this.members[seat];
    return member.body.mode === Mode.walk && isAtMouth(this.game, member);
  }

  override onDeed(seat: Seat, deed: string) {
    if (seat !== this.turn || (deed !== 'beat' && deed !== 'offbeat')) return;
    const { id } = this.members[seat];
    if (deed === 'beat') this.n++;
    this.tell(deed === 'beat' ? 'beat' : 'missed', { id, n: this.n });
    this.turn = otherSeat(seat);
  }

  partOf(seat: Seat): Assignment {
    if (!this.isInPlace(seat)) {
      const [x, y, z] = this.game.world.gate(ON_BOARD);
      return { part: 'meet', at: [x, y + LANDING_BOARD.y, z, LANDING_BOARD.r] };
    }
    if (!this.isInPlace(otherSeat(seat))) return { part: 'await' };
    return { part: this.turn === seat ? 'beat' : 'listen' };
  }

  jobOf(): Job {
    return 'nurse';
  }
}
