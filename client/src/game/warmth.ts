// Two friends who warm each other, seen by the one and by the other: both glow, and the warmth rises between them.
import { Act, Hint } from '../../../shared/actions.ts';
import type { Body } from '../../../shared/move.ts';
import type { RGB } from '../world/effects/palette.ts';
import type { GameClient } from './game.ts';
import { relativeSize } from './pose.ts';

const COLOR: RGB = [1, 0.5, 0.16];
/** The server tells it again every 6 seconds while it goes on. */
const TOLD_SECONDS = 7;
/** Friends who warm each other are not further apart than this (cm). */
const RANGE = 7;
const RADIUS = 2.1;
/** Slow breathing of the glow, in radians per second. */
const PACE = 5;
const SPARK_SECONDS = 0.35;

export class Warmth {
  private readonly game: GameClient;
  /** Who warms the player. */
  private helper = { id: 0, secondsLeft: 0 };
  private nextSparkIn = 0;

  constructor(game: GameClient) {
    this.game = game;
    game.net.listen('welcome', () => this.forget());
    game.net.listen('warms', ({ id }) => {
      this.helper = { id, secondsLeft: TOLD_SECONDS };
    });
    game.net.listen('warmed', () => this.forget());
  }

  private forget() {
    this.helper = { id: 0, secondsLeft: 0 };
  }

  /** The other one, whoever of the two gives the warmth. */
  private get partner(): number {
    const { net, own } = this.game;
    const { self } = net;
    if (!self || self.hp <= 0) return 0;
    if (self.hint === Hint.warm && own.act === Act.shiver) return self.hintTarget;
    const { id, secondsLeft } = this.helper;
    return secondsLeft > 0 && net.remotes.get(id)?.act === Act.shiver ? id : 0;
  }

  update(dt: number, player: Body) {
    const { effects, time } = this.game;
    this.helper.secondsLeft -= dt;
    const friend = this.game.seen(this.partner);
    if (!friend) return;
    const { x, y, z, kind } = player;
    if (Math.hypot(friend.x - x, friend.y - y, friend.z - z) > RANGE) return;
    const light = 0.55 + 0.2 * Math.sin(time * PACE);
    const radius = RADIUS * relativeSize(kind);
    effects.halo(x, y, z, radius, COLOR, light);
    effects.halo(friend.x, friend.y, friend.z, radius, COLOR, light);
    this.nextSparkIn -= dt;
    if (this.nextSparkIn > 0) return;
    this.nextSparkIn = SPARK_SECONDS;
    effects.burst('heal', (x + friend.x) / 2, (y + friend.y) / 2, (z + friend.z) / 2, 0, 1, 0, 0.4);
  }
}
