// When the arrows that lead to the goal are visible: for a moment at every new stage of the way, then again only now and
// then. Bee vision shows them at any time.
import { damp } from '../engine/math.ts';

/** Values of the setting `arrows`. */
export const WayArrowsMode = { off: 0, sometimes: 1, always: 2 } as const;

const SHOW_SECONDS = 3.5;
const PAUSE_SECONDS = 25;
/** A new stage of the way shows them earlier, but never sooner than this after the last time (s). */
const SHORTEST_PAUSE_SECONDS = 7;
/** Speed of fading in and out (1/s), and the strength below which nothing is drawn. */
const FADE_RATE = 5;
const INVISIBLE = 0.02;

export class WayArrows {
  /** Opacity, 0..1. */
  strength = 0;
  private stage = '';
  /** The current stage has not been shown yet. */
  private isStageNew = false;
  private showFor = 0;
  /** Seconds since they were last visible. */
  private hiddenFor = PAUSE_SECONDS;

  /** `stage` names the part of the way the player is on; empty: there is no goal. */
  update(dt: number, stage: string, mode: number, isAskedFor: boolean) {
    if (stage !== this.stage) {
      this.stage = stage;
      this.isStageNew = true;
    }
    if (this.showFor > 0) {
      this.showFor -= dt;
      this.hiddenFor = 0;
    } else {
      this.hiddenFor += dt;
      const pause = this.isStageNew ? SHORTEST_PAUSE_SECONDS : PAUSE_SECONDS;
      if (stage && this.hiddenFor >= pause) {
        this.showFor = SHOW_SECONDS;
        this.isStageNew = false;
      }
    }
    const isShown =
      !!stage && mode !== WayArrowsMode.off && (mode === WayArrowsMode.always || this.showFor > 0 || isAskedFor);
    this.strength += ((isShown ? 1 : 0) - this.strength) * damp(FADE_RATE, dt);
    if (!isShown && this.strength < INVISIBLE) this.strength = 0;
  }
}
