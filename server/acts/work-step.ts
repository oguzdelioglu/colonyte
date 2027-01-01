import type { Load, LoadEnd } from '../../shared/actions.ts';
import type { Job } from '../../shared/constants.ts';
import { GIFT } from '../../shared/lineage.ts';
import { clamp } from '../../shared/rng.ts';
import { BRIGHT_ZONE, GRADE } from '../../shared/rules.ts';
import type { Entity } from '../entity.ts';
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
export function reportGrade(entity: Entity, grade: Grade) {
  const isWellTimed = grade === Grade.wellTimed;
  entity.wellTimedInRow = isWellTimed ? entity.wellTimedInRow + 1 : 0;
  if (isWellTimed) entity.energy = Math.min(100, entity.energy + GRADE.energy);
  entity.client?.event({ t: 'work', q: grade, n: entity.wellTimedInRow });
}

/** One step of the selected work. The same object is used for every bee, which saves an allocation per tick. */
export class WorkStep {
  readonly game: Game;
  entity!: Entity;
  /** the cell, flower, place or bee the work is about */
  target = 0;
  dt = 0;
  /** the key was released inside the bright zone in this step */
  isWellTimed = false;
  private readonly chooseAgain: (entity: Entity) => void;

  constructor(game: Game, chooseAgain: (entity: Entity) => void) {
    this.game = game;
    this.chooseAgain = chooseAgain;
  }

  set(entity: Entity, dt: number, isWellTimed: boolean) {
    this.entity = entity;
    this.target = entity.hintTarget;
    this.dt = dt;
    this.isWellTimed = isWellTimed;
  }

  /** Looks for the next work, because this one is done or has become impossible. */
  reselect() {
    this.chooseAgain(this.entity);
  }

  /**
   * Advances one unit of timed work that takes `seconds` at skill 1.
   * Returns 0 while it goes on, and once it is finished the factor for the experience it is worth.
   */
  advanceUnit(seconds: number, job: Job): number {
    const { entity } = this;
    const isCheered = entity.cheeredUntil > this.game.time;
    const speed = (entity.skill(job) * (isCheered ? GIFT.company.work : 1)) / seconds;
    if (entity.bot) return this.advanceBotUnit(speed);
    if (!entity.zoneStart) {
      entity.zoneWidth = clamp(BRIGHT_ZONE.open * speed, BRIGHT_ZONE.min, BRIGHT_ZONE.max);
      entity.zoneStart = this.game.rng.range(BRIGHT_ZONE.from, BRIGHT_ZONE.to);
    }
    if (!this.isWellTimed) {
      const isPastZone = entity.work > entity.zoneStart + entity.zoneWidth;
      entity.pace = speed * (isPastZone ? BRIGHT_ZONE.drag : 1);
      entity.work += this.dt * entity.pace;
      entity.workProgress = Math.min(1, entity.work);
      if (entity.work < 1) return 0;
      entity.mustRelease = true;
    }
    entity.work = 0;
    entity.zoneStart = 0;
    entity.workProgress = 0;
    entity.pace = 0;
    reportGrade(entity, this.isWellTimed ? Grade.wellTimed : Grade.held);
    return this.isWellTimed ? GRADE.fine : GRADE.plain;
  }
  private advanceBotUnit(speed: number): number {
    const { entity } = this;
    entity.work += this.dt * speed;
    entity.workProgress = Math.min(1, entity.work);
    if (entity.work < 1) return 0;
    entity.work = 0;
    return 1;
  }

  /** Continuous work: the ring fills while `left` runs out. `done`: how much less it has become in this step. */
  showRest(left: number, done: number) {
    const { entity } = this;
    entity.workFrom = Math.max(entity.workFrom, left + done);
    entity.workProgress = entity.workFrom > 0 ? clamp(1 - left / entity.workFrom) : 1;
  }

  /** A load is complete or given away. `hasMore`: the same place has something else, and the work goes on with it. */
  endLoad(load: Load, end: LoadEnd, hasMore = false) {
    this.entity.client?.event({ t: 'load', k: load, e: end, ...(hasMore ? { more: 1 } : {}) });
  }

  /** Continuous work done in portions: true whenever the next portion is complete. */
  completesPortion(amount: number): boolean {
    this.entity.flow += amount;
    if (this.entity.flow < 1) return false;
    this.entity.flow -= 1;
    return true;
  }
}
