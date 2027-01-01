// Measures how long and how smoothly somebody plays, and reports it in parts.
import { deviceInUse } from '../game/device.ts';
import { countMilestone, type Side } from './analytics.ts';

const REPORT_SECONDS = 300;
const MIN_REPORT_SECONDS = 5;
/** Longer frames are pauses: the tab was hidden or the computer slept. */
const MAX_FRAME_MS = 1000;

export class PlayClock {
  private readonly describe: () => { side: Side; quality: string };
  private frames = 0;
  private playedMs = 0;

  constructor(describe: () => { side: Side; quality: string }) {
    this.describe = describe;
    addEventListener('pagehide', () => this.report());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.report();
    });
  }

  /** Called for every frame of the running game. */
  add(frameMs: number) {
    if (!frameMs || frameMs > MAX_FRAME_MS) return;
    this.frames++;
    this.playedMs += frameMs;
    if (this.playedMs >= REPORT_SECONDS * 1000) this.report();
  }

  private report() {
    const seconds = this.playedMs / 1000;
    if (seconds < MIN_REPORT_SECONDS) return;
    countMilestone('play_time', {
      ...this.describe(),
      seconds: Math.round(seconds),
      fps: Math.round(this.frames / seconds),
      device: deviceInUse(),
    });
    this.frames = 0;
    this.playedMs = 0;
  }
}
