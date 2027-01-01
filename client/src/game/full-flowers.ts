// A gift of the honey branch of the lineage: the fullest flowers around the player glint in the distance. Each one only
// for a moment and then another, so that the meadow stays calm.
import { Mode } from '../../../shared/actions.ts';
import { GIFT, GIFT_AT, pointsIn } from '../../../shared/lineage.ts';
import { smooth } from '../engine/math.ts';
import type { RGB } from '../world/effects/palette.ts';
import type { GameClient } from './game.ts';

const COLOR: RGB = [1, 0.84, 0.42];
/** Seconds between two searches. */
const SEARCH_SECONDS = 0.8;
/** Nectar of a flower in the message of the server when it is full. */
const FULL_LEVEL = 15;
/** Closer than this the flower itself shows how full it is, in cm. */
const NEAR = 14;
/** How fast a flower comes and goes, in radians per second, and the step from one to the next. */
const PACE = 1.3;
const STEP = 2.4;

export class FullFlowers {
  private readonly game: GameClient;
  private found: number[] = [];
  private untilSearch = 0;

  constructor(game: GameClient) {
    this.game = game;
  }

  private get canSee() {
    const { predictor, guide, kin } = this.game;
    const { mode } = predictor.view;
    return (
      pointsIn(kin.tree, 'honey') >= GIFT_AT[0] &&
      guide.finder.hasRoomForNectar &&
      (mode === Mode.fly || mode === Mode.walk)
    );
  }

  draw(dt: number) {
    if (!this.canSee) {
      this.found = [];
      this.untilSearch = 0;
      return;
    }
    const { predictor, guide, world, effects, time } = this.game;
    const { view } = predictor;
    this.untilSearch -= dt;
    if (this.untilSearch <= 0) {
      this.untilSearch = SEARCH_SECONDS;
      const { reach, count, nectar } = GIFT.flowers;
      this.found = guide.finder.fullFlowers(view, reach, count, Math.ceil(nectar * FULL_LEVEL));
    }
    for (const id of this.found) {
      const { x, y, z, nx, ny, nz, radius } = world.flowers[id]!;
      const distance = Math.hypot(x - view.x, y - view.y, z - view.z);
      const light = Math.max(0, Math.sin(time * PACE + id * STEP)) ** 2 * smooth(NEAR, NEAR * 2, distance);
      if (id === guide.step?.flower) continue;
      effects.halo(x + nx, y + ny, z + nz, Math.max(radius * 0.8, 1 + distance * 0.011), COLOR, 0.75 * light);
    }
  }
}
