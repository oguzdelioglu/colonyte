import type { Job } from '../../shared/constants.ts';
import { clamp } from '../../shared/rng.ts';
import { GRADE, ZONE } from '../../shared/rules.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';

/** How a press of the use key went. */
export const Grade = {
  /** released too early, the work is lost */
  tooEarly: 0,
  /** held to the end */
  held: 1,
  /** released inside the bright zone */
  wellTimed: 2,
} as const;
type Grade = (typeof Grade)[keyof typeof Grade];

/** Tells the player how the last press went. Good timing gives back a little energy. */
export function reportGrade(ent: Ent, grade: Grade) {
  const isWellTimed = grade === Grade.wellTimed;
  ent.fine = isWellTimed ? ent.fine + 1 : 0;
  if (isWellTimed) ent.energy = Math.min(100, ent.energy + GRADE.energy);
  ent.client?.event({ t: 'work', q: grade, n: ent.fine });
}

/** One step of the selected work. The same object is used for every bee, which saves an allocation per tick. */
export class WorkStep {
  readonly game: Game;
  ent!: Ent;
  /** the cell, flower, place or bee the work is about */
  target = 0;
  dt = 0;
  /** the key was released inside the bright zone in this step */
  isWellTimed = false;
  private readonly chooseAgain: (ent: Ent) => void;

  constructor(game: Game, chooseAgain: (ent: Ent) => void) {
    this.game = game;
    this.chooseAgain = chooseAgain;
  }

  set(ent: Ent, dt: number, isWellTimed: boolean) {
    this.ent = ent;
    this.target = ent.hintRef;
    this.dt = dt;
    this.isWellTimed = isWellTimed;
  }

  /** Looks for the next work, because this one is done or has become impossible. */
  reselect() {
    this.chooseAgain(this.ent);
  }

  /**
   * Advances one unit of timed work that takes `seconds` at skill 1.
   * Returns 0 while it goes on, and once it is finished the factor for the experience it is worth.
   */
  advanceUnit(seconds: number, job: Job): number {
    const { ent } = this;
    const speed = ent.skill(job) / seconds;
    if (ent.bot) return this.advanceBotUnit(speed);
    if (!ent.sweet) {
      ent.wide = clamp(ZONE.open * speed, ZONE.min, ZONE.max);
      ent.sweet = this.game.rng.range(ZONE.from, ZONE.to);
    }
    if (!this.isWellTimed) {
      const isPastZone = ent.work > ent.sweet + ent.wide;
      ent.pace = speed * (isPastZone ? ZONE.drag : 1);
      ent.work += this.dt * ent.pace;
      ent.prog = Math.min(1, ent.work);
      if (ent.work < 1) return 0;
      ent.spent = true;
    }
    ent.work = 0;
    ent.sweet = 0;
    ent.prog = 0;
    ent.pace = 0;
    reportGrade(ent, this.isWellTimed ? Grade.wellTimed : Grade.held);
    return this.isWellTimed ? GRADE.fine : GRADE.plain;
  }
  private advanceBotUnit(speed: number): number {
    const { ent } = this;
    ent.work += this.dt * speed;
    ent.prog = Math.min(1, ent.work);
    if (ent.work < 1) return 0;
    ent.work = 0;
    return 1;
  }

  /** Continuous work done in portions: true whenever the next portion is complete. */
  completesPortion(amount: number): boolean {
    this.ent.flow += amount;
    if (this.ent.flow < 1) return false;
    this.ent.flow -= 1;
    return true;
  }
}
