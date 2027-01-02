// The colony: the 28,800 cells of the comb are its real state. Virtual workers (the population) keep the basic order
// going, players and bots work on the same cells by hand. The economy follows the seasons and balances itself.
import { BROOD, CELLS, Cell, cellRow, cellSide, packCell, STILL_HUNGRY } from '../shared/comb.ts';
import { decodeRuns, encodeRuns, Msg, Writer } from '../shared/protocol.ts';
import { clamp, lerp, type Rng, smoothStep } from '../shared/rng.ts';
import { CombCells, FULL_LEVEL, UNSUITABLE } from './colony/cells.ts';
import { type ColonyEnv, NEST_TEMPERATURE, summerHeat, winterLoss } from './colony/climate.ts';
import { furnishComb } from './colony/founding.ts';
import { BLOOM, BROOD_NEST, EGG_LAYING, MORTALITY, valueInSeason } from './colony/seasons.ts';
import { Succession } from './colony/succession.ts';

export type { ColonyEnv } from './colony/climate.ts';
export { BLOOM } from './colony/seasons.ts';

export const POP_START = 2400;
export const HONEY_GOAL = 2600;

/** Time in which the virtual workers visit every cell once (s). */
const SCAN_SECONDS = 12;
/** Food stores the foragers aim for: near this amount they bring less (cell levels). */
const FOOD_GOAL = 66000;
/** A larger colony needs more for the winter. Without this, good nurses would starve it (cell levels). */
const FOOD_PER_BEE = 26;
/** A swarm takes this share of the bees along, and honey for the journey (cell levels, at most a share of the stores). */
const SWARM_SHARE = 0.45;
const SWARM_HONEY = 6000;
const SWARM_HONEY_SHARE = 0.25;
const COLLAPSE_POPULATION = 150;
/** Eggs of a hungry queen and of one who is fed all the time, compared with the usual ones. */
const LAYING_WHEN_HUNGRY = 0.7;
const LAYING_WHEN_FED = 1.3;
/** How well the bees of the court feed the queen when nobody helps them (0..1). */
export const USUAL_CARE = 0.5;

/** So many dirty and worn cells always remain for the players. */
const SPARE_DIRTY_CELLS = 70;
const SPARE_WORN_CELLS = 60;
/** A cell from which a bee has hatched is worn with this chance. */
const WEAR_BY_BROOD = 0.05;
/** In frost the wax gets brittle: below this temperature outside (°C), with this chance for each visit of a clean cell,
 *  until so many cells are worn. */
const FROST = { below: 2, chance: 0.0002, limit: 150 } as const;
/** A night of frost in which nobody kept the cluster warm: share of the bees and of the eggs and larvae that die, and the
 *  number of cells that break. */
const FREEZING = { bees: 0.06, brood: 0.3, cells: 45 } as const;
/** Warmth of the cluster that the bees can make up for by shivering (°C), and the time in which that wears off (s). */
const MOST_WARMTH = 4;
const WARMTH_SECONDS = 20;
/** What the honey of a cell that was opened for them is good for (°C). */
const WARMTH_PER_MEAL = 0.5;
/** Most cells in one network message. */
const DELTA_CELLS = 700;
/** Players only see four shades of hunger: the level with which a larva of this satiety is shown. */
function shownSatiety(satiety: number): number {
  if (satiety >= 12) return FULL_LEVEL;
  if (satiety >= 7) return 9;
  return satiety >= 3 ? 5 : satiety;
}

type SavedColony = ReturnType<Colony['save']>;

export class Colony extends CombCells {
  pop = POP_START;
  /** Temperature of the brood nest (°C). */
  temp = NEST_TEMPERATURE;
  /** 0..1: how far the entrance is narrowed with propolis. */
  gate = 0;
  /** Cooling by water and fanning; wears off. */
  cooling = 0;
  /** Heating by shivering bees (°C); wears off. */
  warmth = 0;
  /** 0..1: how well the queen is fed. */
  queenCare = USUAL_CARE;
  generation = 1;
  /** The queen, the young queens and the swarm. */
  readonly succession = new Succession(this);
  /** Contributions in total, for the display. */
  made = { bees: 0, honey: 0 };
  onEvent: (e: string) => void = () => {};
  /** The next cell the virtual workers visit. */
  private nextCell = 0;
  private isFrosty = false;
  /** Work and goods that do not yet add up to a whole cell level, egg or cell. */
  private pending = { nectar: 0, pollen: 0, eat: 0, lay: 0, build: 0 };
  private writer = new Writer(8192);

  constructor(rng: Rng) {
    super(rng);
    this.found();
  }

  /** A new colony: the middle comb half built, a small brood nest, some honey. `keep`: without brood. */
  found(keep = false) {
    this.clear();
    furnishComb(this, this.rng, keep);
    this.pop = POP_START;
    this.succession.reset();
    this.temp = NEST_TEMPERATURE;
    this.gate = 0;
  }

  // ---- virtual workers ----
  step(dt: number, v: ColonyEnv) {
    this.time += dt;
    const food = this.honey + this.nectar;
    const heatStress = clamp((this.temp - 36.6) / 3);
    const coldStress = clamp((31.5 - this.temp) / 5);
    this.isFrosty = v.air < FROST.below;
    this.visitCells(dt, food, heatStress, coldStress);
    const { built } = this;
    this.collectAndConsume(dt, v, food);
    this.storeHarvest();
    const isStarving = this.feedPopulation();
    this.layEggs(valueInSeason(BROOD_NEST, v.season));
    this.buildComb(dt, v, food, built);
    const mortality = valueInSeason(MORTALITY, v.season) * (1 + coldStress * 5 + heatStress * 2);
    this.pop = Math.max(0, this.pop - this.pop * (mortality + (isStarving ? 0.006 : 0)) * dt);
    this.regulateTemperature(dt, v, food);
    this.gate = Math.max(0, this.gate - dt / 5400);
    const news = this.succession.step(dt, v, this.pop);
    if (news === 'swarm') this.divide();
    else if (news) this.onEvent(news);
    if (this.pop < COLLAPSE_POPULATION) this.collapse();
  }

  /** Goes through the cells in order; one round takes 12 seconds. */
  private visitCells(dt: number, food: number, heatStress: number, coldStress: number) {
    const visits = Math.min(CELLS, Math.ceil((CELLS * dt) / SCAN_SECONDS));
    const larvae = this.count[Cell.larva]!;
    const canFeed = this.pollen > 15 && food > 60;
    const nursing = canFeed ? clamp((this.pop * 0.35 * 2.6) / Math.max(1, larvae)) : 0.12;
    for (let k = 0; k < visits; k++) {
      const cell = this.nextCell;
      this.nextCell = (cell + 1) % CELLS;
      if (!this.reserved.has(cell)) this.visitCell(cell, nursing, heatStress, coldStress);
    }
  }

  private visitCell(cell: number, nursing: number, heatStress: number, coldStress: number) {
    const age = this.time - this.since[cell]!;
    switch (this.type(cell)) {
      case Cell.egg:
        if (age > BROOD.egg) this.set(cell, Cell.larva, 9);
        break;
      case Cell.larva:
        if (age > BROOD.larva) this.set(cell, Cell.brood, 0);
        else this.nurseLarva(cell, nursing, heatStress, coldStress);
        break;
      case Cell.brood:
        if (age > BROOD.pupa + (cell % 97)) this.hatch(cell);
        break;
      case Cell.dirty:
        if (this.count[Cell.dirty]! > SPARE_DIRTY_CELLS && this.rng.next() < 0.22) this.set(cell, Cell.clean, 0);
        break;
      case Cell.worn:
        if (this.count[Cell.worn]! > SPARE_WORN_CELLS && !this.isFrosty && this.rng.next() < 0.1)
          this.set(cell, Cell.clean, 0);
        break;
      case Cell.clean:
        if (this.isFrosty && this.count[Cell.worn]! < FROST.limit && this.rng.next() < FROST.chance) this.wear(cell);
        break;
      case Cell.nectar:
        this.thickenNectar(cell, age);
        break;
      case Cell.honey:
        if (this.level(cell) < FULL_LEVEL && age > 260 && this.rng.next() < 0.1) this.mergeHoney(cell);
        break;
    }
  }

  /** The larva gets hungrier, is fed or not, and may die of hunger, heat or cold. */
  private nurseLarva(cell: number, nursing: number, heatStress: number, coldStress: number) {
    const { rng } = this;
    const level = this.level(cell);
    let satiety = level - 2;
    if (rng.next() < nursing * 0.36) {
      satiety = FULL_LEVEL;
      this.pending.eat += 0.09;
      if (rng.next() < 0.085) this.take(Cell.pollen, 1);
    }
    if (satiety <= 0) {
      satiety = 0;
      if (rng.next() < 0.16) {
        this.set(cell, Cell.dirty, 0);
        return;
      }
    }
    if ((heatStress || coldStress) && rng.next() < (heatStress + coldStress) * 0.05) {
      this.set(cell, Cell.dirty, 0);
      return;
    }
    const shown = shownSatiety(satiety);
    const isNoticeable = Math.abs(shown - level) >= 3 || satiety === 0;
    this.setSatiety(cell, satiety, isNoticeable && shown !== level);
  }

  /** Changes the level without restarting the age; the players only get to know noticeable changes. */
  private setSatiety(cell: number, satiety: number, isNoticeable: boolean) {
    const before = this.cells[cell]!;
    const after = packCell(Cell.larva, satiety);
    if (before === after) return;
    this.levelSum[Cell.larva]! += satiety - (before >> 4);
    this.cells[cell] = after;
    if (isNoticeable) this.dirtySet.add(cell);
  }

  private hatch(cell: number) {
    this.pop += 1 + this.care[cell]! * 0.25;
    this.made.bees++;
    if (this.rng.next() < WEAR_BY_BROOD) this.wear(cell);
    else this.set(cell, Cell.dirty, 0);
  }

  /** The walls of the cell break: it stays empty until somebody repairs it. */
  wear(cell: number) {
    this.set(cell, Cell.worn, 0);
  }

  private thickenNectar(cell: number, age: number) {
    const level = this.level(cell);
    if (age <= 200 || this.rng.next() >= 0.1 * (level > 7 ? 1 : 0.35)) return;
    this.set(cell, Cell.honey, level);
    this.made.honey += level;
  }

  /** Moves honey from a cell that is not full into another one. */
  private mergeHoney(cell: number) {
    const level = this.level(cell);
    const other = this.pick(Cell.honey, 5, (candidate) =>
      candidate === cell || this.level(candidate) >= FULL_LEVEL ? UNSUITABLE : this.level(candidate),
    );
    if (other < 0) return;
    const moved = Math.min(level, FULL_LEVEL - this.level(other));
    this.set(other, Cell.honey, this.level(other) + moved);
    if (level - moved <= 0) this.set(cell, Cell.clean, 0);
    else this.set(cell, Cell.honey, level - moved);
  }

  /** What the foragers bring, the population eats and the queen lays in this step. */
  private collectAndConsume(dt: number, v: ColonyEnv, food: number) {
    const { pending } = this;
    const daylight = 1 - v.night;
    const foraging =
      this.pop * 0.38 * daylight * (1 - 0.9 * v.rain) * smoothStep(8, 14, v.air) * valueInSeason(BLOOM, v.season);
    const cold = clamp((14 - v.air) / 16);
    const goal = Math.max(FOOD_GOAL, FOOD_PER_BEE * this.pop);
    pending.nectar += foraging * 0.031 * clamp((goal - food) / 24000, 0.12, 1.25) * dt;
    pending.pollen += foraging * 0.0072 * dt * this.pollenDemand();
    pending.eat += this.pop * (0.0014 + 0.0054 * cold) * dt;
    pending.lay += this.layingRate(v.season, food) * dt;
  }

  private pollenDemand(): number {
    if (this.pollen < 2500) return 1.5;
    return this.pollen > 6500 ? 0.1 : 0.8;
  }

  /** Eggs per second. */
  private layingRate(season: number, food: number): number {
    const { hasQueen, isSwarming } = this.succession;
    if (!hasQueen || isSwarming) return 0;
    const isBroodNestUncomfortable = this.temp > 38 || this.temp < 29;
    return (
      1.3 *
      valueInSeason(EGG_LAYING, season) *
      lerp(LAYING_WHEN_HUNGRY, LAYING_WHEN_FED, this.queenCare) *
      clamp(this.pop / 1200, 0.3, 1.2) *
      clamp(food / 5000, 0.1, 1) *
      (isBroodNestUncomfortable ? 0.3 : 1)
    );
  }

  private storeHarvest() {
    const { pending } = this;
    if (pending.nectar >= 4) {
      const units = Math.floor(pending.nectar);
      pending.nectar -= units;
      this.put(Cell.nectar, units);
    }
    if (pending.pollen >= 3) {
      const units = Math.floor(pending.pollen);
      pending.pollen -= units;
      this.put(Cell.pollen, units);
    }
  }

  /** True if there was not enough food. */
  private feedPopulation(): boolean {
    const { pending } = this;
    if (pending.eat < 2) return false;
    const units = Math.floor(pending.eat);
    pending.eat -= units;
    return this.eat(units) < units * 0.5;
  }

  /** `edge`: how far out the brood nest reaches. Eggs for which there is no room in it are lost. */
  private layEggs(edge: number) {
    while (this.pending.lay >= 1) {
      this.pending.lay--;
      const cell = this.pick(Cell.clean, 12, (i) => (this.zone[i]! < edge ? -this.zone[i]! : UNSUITABLE));
      if (cell >= 0) this.set(cell, Cell.egg, 0);
    }
  }

  /** Builds new cells from honey when space runs short. */
  private buildComb(dt: number, v: ColonyEnv, food: number, built: number) {
    const { pending } = this;
    const needsSpace = this.count[Cell.clean]! < built * 0.16 && this.count[Cell.none]! > 0;
    if (needsSpace && food > 9000 && v.air > 14) pending.build += dt * clamp(this.pop / 3000) * 0.5;
    if (pending.build < 1) return;
    pending.build--;
    const cell = this.pick(Cell.none, 30, (i) => (this.frontier(i) ? this.buildingScore(i) : UNSUITABLE));
    if (cell < 0) return;
    this.eat(3);
    this.set(cell, Cell.clean, 0);
  }

  /** The middle comb and the upper rows come first. */
  private buildingScore(cell: number): number {
    const isMiddleComb = cellSide(cell) === 2 || cellSide(cell) === 3;
    return cellRow(cell) * 0.02 + (isMiddleComb ? 1 : 0) + this.rng.next();
  }

  /** In summer water and fanning cool the hive, in winter the cluster keeps it warm and shivering bees help. */
  private regulateTemperature(dt: number, v: ColonyEnv, food: number) {
    this.cooling = Math.max(0, this.cooling - dt * 0.02);
    this.warmth = Math.min(MOST_WARMTH, this.warmth) * Math.exp(-dt / WARMTH_SECONDS);
    const cooling = Math.min(this.cooling, 3) * 0.9;
    const loss = Math.max(0, winterLoss(v, this.pop, food) - this.warmth);
    const target = NEST_TEMPERATURE + summerHeat(v.air) - cooling - loss;
    this.temp += (Math.max(target, v.air + 4) - this.temp) * (1 - Math.exp(-dt / 40));
  }

  /** The old queen moves out with nearly half of the bees: the natural limit of the growth. */
  divide() {
    this.pop *= 1 - SWARM_SHARE;
    this.eat(Math.min(SWARM_HONEY, (this.honey + this.nectar) * SWARM_HONEY_SHARE));
    this.generation++;
    this.succession.settle();
    this.onEvent('swarm');
  }

  /** The cluster got too cold in a night of frost. */
  freeze() {
    const { rng } = this;
    this.pop *= 1 - FREEZING.bees;
    for (const type of [Cell.egg, Cell.larva]) {
      for (const cell of this.cellsOf(type)) if (rng.next() < FREEZING.brood) this.set(cell, Cell.dirty, 0);
    }
    for (let i = 0; i < FREEZING.cells; i++) {
      const cell = this.pick(Cell.clean, 1, () => 0);
      if (cell >= 0) this.wear(cell);
    }
  }

  /** So few bees cannot go on. Others move in and start again. */
  private collapse() {
    this.onEvent('collapse');
    this.generation++;
    this.found();
  }

  // ---- work by hand ----
  /** Whether there is a larva in the cell that can be fed. */
  hasHungryLarva(i: number): boolean {
    return this.type(i) === Cell.larva && this.level(i) <= STILL_HUNGRY;
  }

  feed(i: number): boolean {
    if (!this.hasHungryLarva(i)) return false;
    this.set(i, Cell.larva, FULL_LEVEL, false);
    this.care[i] = Math.min(12, this.care[i]! + 1);
    return true;
  }

  clean(i: number) {
    if (this.type(i) !== Cell.dirty) return false;
    this.set(i, Cell.clean, 0);
    return true;
  }

  /** Opens a sealed cell: the honey feeds the bees that heat. */
  uncap(i: number) {
    if (this.type(i) !== Cell.honey || this.level(i) < FULL_LEVEL) return false;
    this.draw(i, 1);
    this.warmth += WARMTH_PER_MEAL;
    return true;
  }

  /** Makes a worn cell usable again. */
  repair(i: number) {
    if (this.type(i) !== Cell.worn) return false;
    this.set(i, Cell.clean, 0);
    return true;
  }

  /** Advances the building of a cell by `k` levels; true once it is finished. */
  build(i: number, k: number) {
    if (!this.frontier(i)) return false;
    const level = this.level(i) + k;
    if (level >= FULL_LEVEL) {
      this.set(i, Cell.clean, 0);
      return true;
    }
    this.set(i, Cell.none, level, false);
    return false;
  }

  /** Fills levels into a cell; returns the amount that went in. Nectar may also go on top of unsealed honey. */
  store(i: number, t: number, units: number) {
    const content = this.type(i);
    const isClean = content === Cell.clean;
    const isOpenHoney = content === Cell.honey && this.level(i) < FULL_LEVEL;
    if (!isClean && content !== t && !(t === Cell.nectar && isOpenHoney)) return 0;
    const level = isClean ? 0 : this.level(i);
    const stored = Math.min(units, FULL_LEVEL - level);
    if (stored <= 0) return 0;
    this.set(i, content === Cell.honey ? Cell.honey : t, level + stored);
    return stored;
  }

  /** Takes levels out of a cell; returns the amount. */
  draw(i: number, units: number) {
    const level = this.level(i);
    const taken = Math.min(units, level);
    if (taken <= 0) return 0;
    if (level - taken <= 0) this.set(i, Cell.clean, 0);
    else this.set(i, this.type(i), level - taken, false);
    return taken;
  }

  /** Turns nectar into honey. */
  ripen(i: number) {
    if (this.type(i) !== Cell.nectar) return false;
    const level = this.level(i);
    this.made.honey += level;
    this.set(i, Cell.honey, level);
    return true;
  }

  /** The death of a bee in the world also counts for the virtual population. */
  lose(k: number) {
    this.pop = Math.max(0, this.pop - k);
  }

  // ---- network and storage ----
  all(): Uint8Array {
    return this.writer.reset().u8(Msg.comb).bytes(encodeRuns(this.cells)).done();
  }

  /** The changed cells since the last call, as many as fit into one message; null if there are none. */
  delta(): Uint8Array | null {
    if (!this.dirtySet.size) return null;
    const message = this.writer.reset().u8(Msg.combDelta);
    let written = 0;
    for (const cell of this.dirtySet) {
      message.u16(cell).u8(this.cells[cell]!);
      this.dirtySet.delete(cell);
      written++;
      if (written >= DELTA_CELLS) break;
    }
    return message.done();
  }

  /** The numbers shown to the players. */
  summary() {
    const { hasQueen, hasHeirs, growth, mood } = this.succession;
    return {
      pop: Math.round(this.pop),
      honey: Math.round(this.honey),
      nectar: Math.round(this.nectar),
      pollen: Math.round(this.pollen),
      brood: this.brood,
      larva: this.count[Cell.larva]!,
      dirty: this.count[Cell.dirty]!,
      clean: this.count[Cell.clean]!,
      worn: this.count[Cell.worn]!,
      built: this.built,
      temp: +this.temp.toFixed(1),
      gate: +this.gate.toFixed(2),
      gen: this.generation,
      queen: hasQueen ? 1 : 0,
      care: +this.queenCare.toFixed(2),
      mood: +mood.toFixed(2),
      heirs: hasHeirs ? +growth.toFixed(2) : undefined,
    };
  }

  save() {
    return {
      cells: Buffer.from(encodeRuns(this.cells)).toString('base64'),
      ages: Buffer.from(new Uint8Array(this.agesInTenths().buffer)).toString('base64'),
      T: this.time,
      pop: this.pop,
      temp: this.temp,
      gate: this.gate,
      gen: this.generation,
      succession: this.succession.save(),
      made: this.made,
    };
  }

  /** `queenless`: in older saves the seconds until the next queen, who did not grow up in a cell then. */
  load(o: Omit<SavedColony, 'succession'> & { succession?: SavedColony['succession']; queenless?: number }) {
    const cells = decodeRuns(new Uint8Array(Buffer.from(o.cells, 'base64')), CELLS);
    const ageBytes = Buffer.from(o.ages, 'base64');
    const ages = new Uint16Array(ageBytes.buffer.slice(ageBytes.byteOffset, ageBytes.byteOffset + ageBytes.length));
    this.restore(cells, ages, o.T);
    this.pop = o.pop;
    this.temp = o.temp;
    this.gate = o.gate;
    this.generation = o.gen;
    this.made = o.made;
    if (o.succession) this.succession.load(o.succession);
    else if (o.queenless) this.succession.loseQueen();
  }
}
