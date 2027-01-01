// Where the player goes on when a work has ended: from an empty flower to the next one, with a full load home. It is shown
// for a moment only.
import { type Load, Mode } from '../../../shared/actions.ts';
import { Kind } from '../../../shared/constants.ts';
import type { Body } from '../../../shared/move.ts';
import type { SelfState } from '../../../shared/protocol.ts';
import { Surface } from '../../../shared/world.ts';
import { clamp } from '../engine/math.ts';
import type { Net } from '../net/net.ts';
import type { Finder } from './guide-finder.ts';
import { isCargo } from './loads.ts';

const SHOWN_SECONDS = 8;
/** It comes and goes softly (s). */
const FADE_SECONDS = 0.4;
/** A flower in the picture is less than this far from the middle of the view, as the cosine of the angle. */
const IN_VIEW = 0.8;

export class WayOn {
  /** The next flower that is worth the way, or -1. */
  flower = -1;
  /** The bee has no more room for this, and should bring it home. */
  full: Load | null = null;
  /** How often a work has ended. With every time the way to the goal is shown again. */
  count = 0;
  private secondsLeft = 0;
  /** A flower has run dry, and the next one has not been looked for yet. */
  private isSearching = false;
  private readonly finder: Finder;

  constructor(net: Net, finder: Finder) {
    this.finder = finder;
    net.listen('welcome', () => this.end());
    net.listen('load', ({ k: load, e: end, more }) => {
      // the bee goes on with the pollen of the same flower
      if (more) return;
      this.end();
      this.count++;
      this.secondsLeft = SHOWN_SECONDS;
      this.isSearching = end === 'empty';
      if (end === 'full' && isCargo(load)) this.full = load;
    });
  }

  /** How clearly it is shown, 0..1. */
  get strength(): number {
    return clamp(Math.min(this.secondsLeft, SHOWN_SECONDS - this.secondsLeft) / FADE_SECONDS);
  }

  /** isFree: the task does not lead to a flower itself, nor to anything urgent. yaw: where the player looks. */
  update(dt: number, body: Body, self: SelfState, isFree: boolean, yaw: number) {
    if (this.secondsLeft <= 0) return;
    this.secondsLeft -= dt;
    if (this.isSearching && isFree) {
      this.isSearching = false;
      this.flower = this.findNext(body, self, yaw);
    }
    const isThere = body.mode === Mode.walk && body.tag === Surface.flower && body.ref === this.flower;
    if (isThere || !isFree) this.flower = -1;
    if (this.secondsLeft <= 0 || self.hp <= 0) this.end();
  }

  /** The nearest one in the picture, or behind the player when there is none. */
  private findNext(body: Body, { kind }: SelfState, yaw: number): number {
    // hornets only drink
    const food = kind === Kind.hornet ? 'nectar' : 'any';
    const isHere = (id: number) => id === body.ref;
    const isInView = (id: number) => {
      const { x, z } = this.finder.place(id);
      const along = (body.x - x) * Math.sin(yaw) + (body.z - z) * Math.cos(yaw);
      return along > IN_VIEW * Math.hypot(x - body.x, z - body.z);
    };
    const ahead = this.finder.flower(body, food, (id) => isHere(id) || !isInView(id));
    return ahead >= 0 ? ahead : this.finder.flower(body, food, isHere);
  }

  private end() {
    this.flower = -1;
    this.full = null;
    this.secondsLeft = 0;
    this.isSearching = false;
  }
}
