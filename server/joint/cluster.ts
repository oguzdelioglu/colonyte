// Cluster: when it is too cold, too dark or too wet to fly, the two warm their home side by side.
import { Act } from '../../shared/actions.ts';
import type { Job } from '../../shared/constants.ts';
import { CLUSTER } from '../../shared/joint.ts';
import { outdoors } from '../duty/conditions.ts';
import type { Game } from '../game.ts';
import { type Assignment, isHome, Joint, type Seat } from './types.ts';

export class Cluster extends Joint {
  readonly k = 'cluster';
  readonly goal = CLUSTER.seconds;

  static obstacle(game: Game) {
    return outdoors(game) ? 'warm' : null;
  }

  private get areSideBySide() {
    return this.members.every(isHome) && this.distance <= CLUSTER.near;
  }

  override review(): boolean {
    if (this.areSideBySide && this.members.every(({ act }) => act === Act.shiver)) this.n++;
    return true;
  }

  partOf(seat: Seat): Assignment {
    return this.wayHome(seat) ?? { part: this.areSideBySide ? 'warm' : 'near' };
  }

  jobOf(): Job {
    return 'nurse';
  }
}
