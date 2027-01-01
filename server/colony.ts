// The colony: the 28,800 cells of the comb are its real state. Virtual workers (the population) keep the basic order
// going, players and bots work on the same cells by hand. The economy follows the seasons and balances itself.
import { BROOD, CELLS, Cell, cellRow, cellSide, packCell } from '../shared/comb.ts';
import { YEAR_S } from '../shared/constants.ts';
import { decodeRuns, encodeRuns, Msg, Writer } from '../shared/protocol.ts';
import { clamp, type Rng, smoothStep } from '../shared/rng.ts';
import { CombCells, FULL_LEVEL, UNSUITABLE } from './colony/cells.ts';
import { furnishComb } from './colony/founding.ts';
import { BLOOM, EGG_LAYING, MORTALITY, valueInSeason } from './colony/seasons.ts';

export { BLOOM } from './colony/seasons.ts';

/** What the colony feels of the world outside. */
export interface ColonyEnv {
  /** 0..4: spring, summer, autumn, winter. */
  season: number;
  /** 0..1 */
  night: number;
  /** 0..1 */
  rain: number;
  /** Temperature (°C). */
  air: number;
}

export const POP_START = 2400;
export const HONEY_GOAL = 2600;

const START_TEMPERATURE = 34.5;
/** Time in which the virtual workers visit every cell once (s). */
const SCAN_SECONDS = 12;
/** Food stores the foragers aim for: near this amount they bring less (cell levels). */
const FOOD_GOAL = 66000;
/** A larger colony needs more for the winter. Without this, good nurses would starve it (cell levels). */
const FOOD_PER_BEE = 26;
/** From this population on the colony can divide. */
const SWARM_POPULATION = 5200;
const COLLAPSE_POPULATION = 150;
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
  temp = START_TEMPERATURE;
  /** 0..1: how far the entrance is narrowed with propolis. */
  gate = 0;
  /** Cooling by water and fanning; wears off. */
  cooling = 0;
  /** Heating by shivering bees; wears off. */
  heatWork = 0;
  generation = 1;
  /** Time until a new queen has grown up (s); 0 = there is a queen. */
  queenless = 0;
  /** Year of the last swarm. */
  swarmed = -1;
  /** Contributions in total, for the display. */
  made = { bees: 0, honey: 0 };
  onEvent: (e: string) => void = () => {};
  /** The next cell the virtual workers visit. */
  private nextCell = 0;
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
    this.queenless = 0;
    this.temp = START_TEMPERATURE;
    this.gate = 0;
  }

  // ---- virtual workers ----
  step(dt: number, v: ColonyEnv) {
    this.time += dt;
    const food = this.honey + this.nectar;
    const heatStress = clamp((this.temp - 36.6) / 3);
    const coldStress = clamp((31.5 - this.temp) / 5);
    this.visitCells(dt, food, heatStress, coldStress);
    const { built } = this;
    this.collectAndConsume(dt, v, food);
    this.storeHarvest();
    const isStarving = this.feedPopulation();
    this.layEggs();
    this.buildComb(dt, v, food, built);
    const mortality = valueInSeason(MORTALITY, v.season) * (1 + coldStress * 5 + heatStress * 2);
    this.pop = Math.max(0, this.pop - this.pop * (mortality + (isStarving ? 0.006 : 0)) * dt);
    this.regulateTemperature(dt, v, food);
    this.gate = Math.max(0, this.gate - dt / 5400);
    this.raiseQueen(dt);
    this.swarmOrCollapse(v, food, built);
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
        // some dirty cells always remain for the players
        if (this.count[Cell.dirty]! > 70 && this.rng.next() < 0.22) this.set(cell, Cell.clean, 0);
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
    this.set(cell, Cell.dirty, 0);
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
    if (this.queenless > 0) return 0;
    const isBroodNestUncomfortable = this.temp > 38 || this.temp < 30;
    return (
      1.3 *
      valueInSeason(EGG_LAYING, season) *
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

  private layEggs() {
    while (this.pending.lay >= 1) {
      this.pending.lay--;
      const cell = this.pick(Cell.clean, 12, (i) => (this.zone[i]! < 0.92 ? -this.zone[i]! : UNSUITABLE));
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

  /** In summer water and fanning cool the hive, in winter the cluster keeps it warm. */
  private regulateTemperature(dt: number, v: ColonyEnv, food: number) {
    this.cooling = Math.max(0, this.cooling - dt * 0.02);
    this.heatWork = Math.max(0, this.heatWork - dt * 0.12);
    const summerHeat = Math.max(0, v.air - 29) * 0.42;
    const cooling = Math.min(this.cooling, 3) * 0.9;
    const target = 34.6 + summerHeat - cooling - this.winterHeatLoss(v.air, food);
    this.temp += (Math.max(target, v.air + 4) - this.temp) * (1 - Math.exp(-dt / 40));
  }

  /** A small or hungry cluster cannot keep warm; shivering bees help (°C). */
  private winterHeatLoss(air: number, food: number): number {
    if (air >= 14) return 0;
    const missingBees = clamp((1100 - this.pop) / 1100) * 9;
    return Math.max(0, missingBees + (food < 60 ? 12 : 0) - Math.min(4, this.heatWork));
  }

  private raiseQueen(dt: number) {
    if (this.queenless <= 0) return;
    this.queenless = Math.max(0, this.queenless - dt);
    if (this.queenless === 0) this.onEvent('newqueen');
  }

  /** A crowded and full colony divides in spring: the natural limit of its growth. A tiny one starts again. */
  private swarmOrCollapse({ season }: ColonyEnv, food: number, built: number) {
    const year = Math.floor(this.time / YEAR_S);
    const isSwarmSeason = season > 0.45 && season < 1.6 && this.swarmed !== year;
    if (isSwarmSeason && this.pop > SWARM_POPULATION && this.count[Cell.clean]! < built * 0.12) {
      this.swarmed = year;
      this.pop *= 0.55;
      this.eat(Math.min(6000, food * 0.25));
      this.generation++;
      this.onEvent('swarm');
    }
    if (this.pop >= COLLAPSE_POPULATION) return;
    this.onEvent('collapse');
    this.generation++;
    this.found();
  }

  // ---- work by hand ----
  feed(i: number): boolean {
    if (this.type(i) !== Cell.larva || this.level(i) > 11) return false;
    this.set(i, Cell.larva, FULL_LEVEL, false);
    this.care[i] = Math.min(12, this.care[i]! + 1);
    return true;
  }

  clean(i: number) {
    if (this.type(i) !== Cell.dirty) return false;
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
    return {
      pop: Math.round(this.pop),
      honey: Math.round(this.honey),
      nectar: Math.round(this.nectar),
      pollen: Math.round(this.pollen),
      brood: this.brood,
      larva: this.count[Cell.larva]!,
      dirty: this.count[Cell.dirty]!,
      clean: this.count[Cell.clean]!,
      built: this.built,
      temp: +this.temp.toFixed(1),
      gate: +this.gate.toFixed(2),
      gen: this.generation,
      queen: this.queenless > 0 ? 0 : 1,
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
      queenless: this.queenless,
      swarmed: this.swarmed,
      made: this.made,
    };
  }

  load(o: SavedColony) {
    const cells = decodeRuns(new Uint8Array(Buffer.from(o.cells, 'base64')), CELLS);
    const ageBytes = Buffer.from(o.ages, 'base64');
    const ages = new Uint16Array(ageBytes.buffer.slice(ageBytes.byteOffset, ageBytes.byteOffset + ageBytes.length));
    this.restore(cells, ages, o.T);
    this.pop = o.pop;
    this.temp = o.temp;
    this.gate = o.gate;
    this.generation = o.gen;
    this.queenless = o.queenless;
    this.swarmed = o.swarmed;
    this.made = o.made;
  }
}
