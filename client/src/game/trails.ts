// The trail of coloured pollen behind those who have chosen one, see `LOOKS` in shared/lineage.ts.
import { Mode } from '../../../shared/actions.ts';
import { TWIN_LOOK } from '../../../shared/bond.ts';
import { LOOKS, styleOf } from '../../../shared/lineage.ts';
import { colorsOf, toLinear } from '../bee/looks.ts';
import type { GameClient } from './game.ts';
import { relativeSize } from './pose.ts';

/** Way between two grains behind the player and behind others, in cm. */
const OWN_SPACING = 1.1;
const SPACING = 2.4;
/** Slower bees leave no trail, in cm/s. */
const MIN_SPEED = 12;
/** Trails further away than this are not seen, in cm. */
const RANGE = 300;
/** At this distance the grains are drawn twice as large, so that they do not vanish, in cm. */
const DOUBLE_SIZE_AT = 70;
/** With more trails than this nearby, all of them get thinner. */
const FULL_TRAILS = 4;
/** Share of the grains in the second colour. */
const SECOND_SHARE = 0.35;
/** From the middle of a bee to the tip of its abdomen, in cm. */
const TAIL = 0.75;

const PALETTE = colorsOf('trail').map(({ main, second }) => ({ main: toLinear(main), second: toLinear(second) }));
/** The trail whose grains twinkle. Those of twins do so too. */
const STARS = LOOKS.trail.findIndex(([name]) => name === 'stars') + 1;

interface Flyer {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  hx: number;
  hy: number;
  hz: number;
  mode: number;
}

export class Trails {
  private readonly game: GameClient;

  constructor(game: GameClient) {
    this.game = game;
  }

  update(dt: number) {
    const { predictor, net, others, kin } = this.game;
    if (!predictor.ready) return;
    const { view } = predictor;
    this.leave(view, view.kind, styleOf(kin.style, 'trail'), OWN_SPACING, 1, dt);
    const near: { flyer: Flyer; kind: number; trail: number; grain: number }[] = [];
    for (const [id, { net: entity }] of net.remotes) {
      const trail = styleOf(entity.style, 'trail');
      const flyer = trail ? others.get(id)?.state : undefined;
      if (!flyer) continue;
      const distance = Math.hypot(flyer.x - view.x, flyer.y - view.y, flyer.z - view.z);
      if (distance <= RANGE) near.push({ flyer, kind: entity.kind, trail, grain: 1 + distance / DOUBLE_SIZE_AT });
    }
    const spacing = SPACING * Math.max(1, near.length / FULL_TRAILS);
    for (const { flyer, kind, trail, grain } of near) this.leave(flyer, kind, trail, spacing, grain, dt);
  }

  /** The grains of one frame, spread over the way that the bee has flown in it. */
  private leave(
    { x, y, z, vx, vy, vz, hx, hy, hz, mode }: Flyer,
    kind: number,
    trail: number,
    spacing: number,
    grain: number,
    dt: number,
  ) {
    const colors = PALETTE[trail - 1];
    const speed = Math.hypot(vx, vy, vz);
    if (!colors || mode !== Mode.fly || speed < MIN_SPEED) return;
    const size = relativeSize(kind);
    for (let count = Math.floor((speed * dt) / spacing + Math.random()); count > 0; count--) {
      const ago = Math.random() * dt;
      this.game.effects.grain(
        x - hx * TAIL * size - vx * ago,
        y - hy * TAIL * size - vy * ago,
        z - hz * TAIL * size - vz * ago,
        Math.random() < SECOND_SHARE ? colors.second : colors.main,
        size * grain,
        trail === STARS || trail === TWIN_LOOK,
      );
    }
  }
}
