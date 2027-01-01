// Who rules the colony: its queen, the young queens in their cells, and the wish of a crowded colony to divide.
import { Cell, cellColumn, cellRow, cellSide } from '../../shared/comb.ts';
import { clamp } from '../../shared/rng.ts';
import { type CombCells, FULL_LEVEL, UNSUITABLE } from './cells.ts';
import type { ColonyEnv } from './climate.ts';

/** What can happen here: young queens are raised, one of them takes over, or the colony divides. */
export type SuccessionEvent = 'heirs' | 'newqueen' | 'swarm';

/** Part of the year in which a colony divides (season axis 0..4). */
const SWARM_SEASON = [0.45, 1.6] as const;
/** A comb of this many cells for each bee has room for all. With more bees they begin to feel crowded. */
const CELLS_PER_BEE = 4.7;
/** The wish to divide grows from nothing to ready in this time when a quarter too many live in the hive (s). */
const MOOD_SECONDS = 840;
const MOOD_STEEPNESS = 4;
/** Outside its season the wish fades in this time (s). */
const FADING_SECONDS = 300;
/** From this wish on the colony raises young queens, below the second value it gives them up again. */
const HEIRS_FROM = 0.4;
const HEIRS_UNTIL = 0.15;
/** What is left of the wish when a swarm had to turn back. */
const MOOD_AFTER_FAILURE = 0.6;
/** Weather in which a swarm leaves. */
const FAIR = { night: 0.3, rain: 0.15, air: 15 } as const;
/** A swarm that nobody accompanies leaves by itself after so much fair weather (s). */
const PATIENCE_SECONDS = 540;

/** Young queens at the same time, and the rows of the brood nest where they hang. */
const HEIRS = 4;
const HEIR_ROWS = [29, 42] as const;
/** They keep this distance from each other, in cells. */
const HEIR_DISTANCE = 6;
/** Time until the first one hatches when only the other bees of the colony care for them (s). */
const ORPHAN_SECONDS = 480;
/** While the old queen is there they grow more slowly, and never further than this. */
const WAITING_SECONDS = 900;
const WAITING_LIMIT = 0.85;
/** What one portion of royal jelly given by hand adds, and how long a cell has enough of it (s). */
const GROWTH_PER_PORTION = 1 / 9;
const PORTION_SECONDS = 15;

/** The sides of the comb where the brood nest is. */
const BROOD_SIDES = [2, 3] as const;
/** What a cell for a young queen is made from, the best first. */
const ORIGINS = [Cell.larva, Cell.dirty, Cell.clean, Cell.brood] as const;

export class Succession {
  hasQueen = true;
  /** 0..1: how far the young queens have grown. 0 as well when there are none. */
  growth = 0;
  /** 0..1: how much the colony wants to divide. At 1 it is ready. */
  mood = 0;
  /** The colony divides only once in a season. */
  hasDivided = false;
  /** The swarm is in the air with its queen: what becomes of it is decided outside. */
  isSwarming = false;
  /** The cell from which the queen has hatched, -1: not known. */
  cradle = -1;
  /** Fair weather that the ready swarm has let pass (s). */
  private waited = 0;
  private readonly comb: CombCells;

  constructor(comb: CombCells) {
    this.comb = comb;
  }

  get isReady(): boolean {
    return this.hasQueen && this.mood >= 1 && !this.isSwarming;
  }

  get hasHeirs(): boolean {
    return this.comb.count[Cell.queen]! > 0;
  }

  /** A new colony with a queen. */
  reset() {
    this.hasQueen = true;
    this.growth = 0;
    this.mood = 0;
    this.hasDivided = false;
    this.isSwarming = false;
    this.cradle = -1;
    this.waited = 0;
  }

  /** Returns what has happened, if anything. */
  step(dt: number, env: ColonyEnv, bees: number): SuccessionEvent | null {
    if (this.isSwarming) return null;
    if (!this.hasQueen) {
      if (!this.hasHeirs) this.raiseHeirs();
      this.grow(dt / ORPHAN_SECONDS, 1);
      return this.growth >= 1 ? this.crown() : null;
    }
    this.updateMood(dt, env.season, bees);
    if (this.hasHeirs) {
      this.grow(dt / WAITING_SECONDS, WAITING_LIMIT);
      if (this.mood < HEIRS_UNTIL) this.giveUpHeirs();
    } else if (this.mood >= HEIRS_FROM) {
      this.raiseHeirs();
      return 'heirs';
    }
    if (!this.isReady || !isFair(env)) return null;
    this.waited += dt;
    return this.waited > PATIENCE_SECONDS ? 'swarm' : null;
  }

  private updateMood(dt: number, season: number, bees: number) {
    const isSeason = season > SWARM_SEASON[0] && season < SWARM_SEASON[1];
    if (!isSeason) this.hasDivided = false;
    if (!isSeason || this.hasDivided) {
      this.mood = Math.max(0, this.mood - dt / FADING_SECONDS);
      return;
    }
    const crowd = (bees * CELLS_PER_BEE) / Math.max(1, this.comb.built);
    this.mood = clamp(this.mood + (clamp((crowd - 1) * MOOD_STEEPNESS, -1, 1) * dt) / MOOD_SECONDS);
  }

  // ---- the young queens ----

  /** Chooses larvae of the brood nest that grow up as queens. */
  private raiseHeirs() {
    const { comb } = this;
    const chosen: number[] = [];
    this.growth = 0;
    for (let i = 0; i < HEIRS; i++) {
      const cell = this.findPlace(BROOD_SIDES[i % BROOD_SIDES.length]!, chosen);
      if (cell < 0) continue;
      chosen.push(cell);
      comb.set(cell, Cell.queen, 0);
      // hungry from the beginning
      comb.since[cell] = comb.time - PORTION_SECONDS;
    }
  }

  private findPlace(side: number, chosen: readonly number[]): number {
    const isFree = (cell: number) =>
      cellSide(cell) === side &&
      cellRow(cell) >= HEIR_ROWS[0] &&
      cellRow(cell) <= HEIR_ROWS[1] &&
      chosen.every((other) => cellSide(other) !== side || distanceInCells(other, cell) >= HEIR_DISTANCE);
    for (const type of ORIGINS) {
      const cell = this.comb.pick(type, 160, (i) => (isFree(i) ? -this.comb.zone[i]! : UNSUITABLE));
      if (cell >= 0) return cell;
    }
    return -1;
  }

  /** The level of their cells shows how far they are. */
  private grow(amount: number, limit: number) {
    const before = this.shownLevel;
    this.growth = Math.max(this.growth, Math.min(limit, this.growth + amount));
    if (this.shownLevel === before) return;
    for (const cell of this.comb.cellsOf(Cell.queen)) this.comb.set(cell, Cell.queen, this.shownLevel, false);
  }

  private get shownLevel() {
    return Math.min(FULL_LEVEL, Math.floor(this.growth * FULL_LEVEL));
  }

  /** Whether a young queen in this cell takes royal jelly right now. */
  isHungry(cell: number): boolean {
    const { comb } = this;
    return comb.type(cell) === Cell.queen && comb.time - comb.since[cell]! >= PORTION_SECONDS;
  }

  /** Royal jelly given by hand. False while the young queen still has enough. */
  nourish(cell: number): boolean {
    if (!this.isHungry(cell)) return false;
    this.grow(GROWTH_PER_PORTION, this.hasQueen ? WAITING_LIMIT : 1);
    this.comb.since[cell] = this.comb.time;
    return true;
  }

  /** The first one hatches and becomes the queen: the one that was fed last. The others make room. */
  private crown(): SuccessionEvent {
    const { comb } = this;
    const heirs = comb.cellsOf(Cell.queen);
    this.cradle = heirs.reduce((best, cell) => (comb.since[cell]! > comb.since[best]! ? cell : best), heirs[0] ?? -1);
    this.giveUpHeirs();
    this.hasQueen = true;
    return 'newqueen';
  }

  private giveUpHeirs() {
    for (const cell of this.comb.cellsOf(Cell.queen)) this.comb.set(cell, Cell.dirty, 0);
    this.growth = 0;
  }

  // ---- the end of a reign ----

  /** The queen is dead, or has left with a swarm. Young queens that are already there get ahead. */
  loseQueen() {
    this.hasQueen = false;
    if (!this.hasHeirs) this.raiseHeirs();
  }

  /** The swarm has found no home and comes back with its queen. Later it tries again. */
  giveUp() {
    this.isSwarming = false;
    this.mood = MOOD_AFTER_FAILURE;
    this.waited = 0;
  }

  /** The swarm has moved out, or has come home without its queen. Either way the next one comes only next year. */
  settle() {
    this.isSwarming = false;
    this.hasDivided = true;
    this.mood = 0;
    this.waited = 0;
    this.loseQueen();
  }

  // ---- storage ----

  save() {
    const { hasQueen, growth, mood, hasDivided, cradle } = this;
    return { hasQueen, growth, mood, hasDivided, cradle };
  }

  /** A swarm that was in the air when the server stopped is at home again. */
  load(saved: ReturnType<Succession['save']>) {
    this.reset();
    Object.assign(this, saved);
  }
}

const isFair = ({ night, rain, air }: ColonyEnv) => night < FAIR.night && rain < FAIR.rain && air > FAIR.air;

const distanceInCells = (a: number, b: number) => Math.hypot(cellColumn(a) - cellColumn(b), cellRow(a) - cellRow(b));
