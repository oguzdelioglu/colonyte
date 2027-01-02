// The web of the task "Bee in a web" hangs on four threads. The one that is due shines, what has been cut swings down, and
// without any thread the whole web falls.
import { THREAD_ANGLES } from '../../../../shared/world.ts';

/** Like a pendulum: how strongly a cut thread is drawn down, and how fast it comes to rest. */
const SWING = { pull: 70, drag: 5.5 } as const;
/** Longest step of the swinging, in s. */
const LONGEST_STEP = 1 / 60;
const FALL_SECONDS = 1.1;
/** How fast the shine comes and goes, and how often it pulses per second. */
const SHINE = { fading: 5, pulse: 1.1 } as const;
/** The threads that are not due shine as well, but less. */
const NOT_DUE = 0.3;
/** When nobody cares for the web any more, the spider mends it after so many seconds. */
const MENDING_SECONDS = 90;

const COUNT = THREAD_ANGLES.length;

export class HeldWeb {
  /** Number of the web, -1: there is none. */
  private web = -1;
  private due = -1;
  private isShown = false;
  private readonly isCut = Array.from({ length: COUNT }, () => false);
  /** How far every thread has swung down: 1 is straight down. */
  private readonly swing = new Float32Array(COUNT);
  private readonly speed = new Float32Array(COUNT);
  private shine = 0;
  private fall = 0;
  private time = 0;
  private forgottenFor = 0;

  /** cut: the threads that are gone. due: the next one, -1 from far away. */
  show(web: number, cut: readonly number[], due: number) {
    const isNew = web !== this.web;
    if (isNew) this.forget();
    this.web = web;
    this.due = due;
    this.isShown = true;
    this.forgottenFor = 0;
    for (let thread = 0; thread < COUNT; thread++) {
      const isCut = cut.includes(thread);
      // what was cut before the player came has come to rest
      if (isCut === this.isCut[thread] && !isNew) continue;
      this.isCut[thread] = isCut;
      this.swing[thread] = isCut && isNew ? 1 : 0;
      this.speed[thread] = 0;
    }
  }

  hide() {
    this.isShown = false;
  }

  private forget() {
    this.web = -1;
    this.isCut.fill(false);
    this.swing.fill(0);
    this.speed.fill(0);
    this.fall = 0;
  }

  /** Whether a web that is torn must still be drawn, because it is just falling. */
  isFalling = (web: number) => web === this.web && this.fall > 0 && this.fall < 1;

  /** activeWebs: which webs are whole, 0 or 1. */
  update(dt: number, activeWebs: readonly number[]) {
    this.time += dt;
    this.shine += (Number(this.isShown) - this.shine) * (1 - Math.exp(-SHINE.fading * dt));
    if (this.web < 0) return;
    const isWhole = !!activeWebs[this.web];
    // it has been spun anew
    if (isWhole && this.fall > 0) this.forget();
    if (!isWhole) {
      this.isCut.fill(true);
      this.fall = Math.min(1, this.fall + dt / FALL_SECONDS);
    }
    if (!this.isShown) this.forgottenFor += dt;
    if (isWhole && this.forgottenFor > MENDING_SECONDS) this.forget();
    for (let left = dt; left > 0; left -= LONGEST_STEP) this.letSwing(Math.min(left, LONGEST_STEP));
  }

  private letSwing(dt: number) {
    for (let thread = 0; thread < COUNT; thread++) {
      if (!this.isCut[thread]) continue;
      const speed = this.speed[thread]! + (1 - this.swing[thread]!) * SWING.pull * dt;
      this.speed[thread] = speed * Math.exp(-SWING.drag * dt);
      this.swing[thread]! += this.speed[thread]! * dt;
    }
  }

  /** What the shader of the webs wants to know. */
  get uniforms() {
    const pulse = 0.78 + 0.22 * Math.sin(this.time * SHINE.pulse * Math.PI * 2);
    const shine = this.shine * pulse;
    return {
      uHeld: [this.web, this.due, shine, shine * NOT_DUE],
      uSwing: this.swing,
      uFall: this.fall,
    };
  }
}
