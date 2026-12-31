// The storm front of the colony event: where it stands now. The wall itself is drawn by the fog, see engine/light.ts.
import { frontRadius } from '../../../shared/storm.ts';
import type { Net } from '../net/net.ts';

/** The seconds of the server are rounded: a smaller difference does not move the front. */
const TOLERANCE = 1.5;
/** Seconds in which the wall appears and disappears. */
const FADE_SECONDS = 5;

export class Storm {
  /** Radius of the free area around the hive in cm, and visibility of the wall, 0..1. */
  radius = 0;
  strength = 0;
  /** Seconds left, or -1 without a storm. */
  private left = -1;

  constructor(net: Net) {
    net.listen('event', ({ k, s }) => {
      if (k !== 'storm') this.left = -1;
      else if (this.left < 0 || Math.abs(this.left - s) > TOLERANCE) this.left = s;
    });
    net.listen('evend', () => {
      this.left = -1;
    });
    net.listen('welcome', () => {
      this.left = -1;
    });
  }

  get isOn() {
    return this.left >= 0;
  }

  update(dt: number) {
    if (this.isOn) {
      this.left = Math.max(0, this.left - dt);
      this.radius = frontRadius(this.left);
    }
    const step = dt / FADE_SECONDS;
    this.strength = this.isOn ? Math.min(1, this.strength + step) : Math.max(0, this.strength - step);
  }
}
