// The surge of royal jelly: what the player has collected, and golden sparks behind everybody who has taken one.
import { SURGE } from '../../../shared/surge.ts';
import type { GameClient } from './game.ts';
import { relativeSize } from './pose.ts';

const SPARKS_PER_SECOND = 14;
/** Sparks further away than this are not seen, in cm. */
const RANGE = 420;

export class Surge {
  /** Tasks collected for the next drop. */
  charge = 0;
  /** Seconds that the own surge still lasts. */
  left = 0;
  /** A drop has become ready. */
  onReady: () => void = () => {};
  /** One was taken. `seconds`: how long it works, `from`: who has shared it. */
  onStart: (seconds: number, from?: string) => void = () => {};
  private readonly game: GameClient;
  /** Seconds that the surge of others still lasts, by their number. */
  private readonly others = new Map<number, number>();
  private untilSpark = 0;

  constructor(game: GameClient) {
    this.game = game;
    game.net.listen('surge', ({ n, s, by }) => {
      const wasReady = this.isReady;
      const wasActive = this.left > 0;
      this.charge = n;
      this.left = s;
      if (this.isReady && !wasReady) this.onReady();
      if (s > 0 && (!wasActive || by)) this.onStart(s, by);
    });
    game.net.listen('glow', ({ id, s }) => this.others.set(id, s));
    game.net.listen('welcome', () => {
      this.charge = 0;
      this.left = 0;
      this.others.clear();
    });
  }

  get isReady() {
    return this.charge >= SURGE.tasks;
  }

  take() {
    if (this.isReady) this.game.net.send({ t: 'surge' });
  }

  update(dt: number) {
    this.left = Math.max(0, this.left - dt);
    for (const [id, seconds] of this.others) {
      if (seconds > dt) this.others.set(id, seconds - dt);
      else this.others.delete(id);
    }
    this.untilSpark -= dt;
    if (this.untilSpark > 0) return;
    this.untilSpark = 1 / SPARKS_PER_SECOND;
    const { view, ready } = this.game.predictor;
    if (!ready) return;
    if (this.left > 0) this.spark(view, view.kind);
    for (const id of this.others.keys()) {
      const other = this.game.others.get(id);
      if (!other) continue;
      const { x, y, z } = other.state;
      if (Math.hypot(x - view.x, y - view.y, z - view.z) < RANGE) this.spark(other.state, other.kind);
    }
  }

  private spark({ x, y, z }: { x: number; y: number; z: number }, kind: number) {
    this.game.effects.burst('spark', x, y, z, 0, 1, 0, 1, relativeSize(kind));
  }
}
