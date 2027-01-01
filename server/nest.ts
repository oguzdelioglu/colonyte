// The nest of the hornets: founded in spring, fed with prey, and empty after the first frost. A larger nest has more
// workers, which the bots are, and its larvae give more of the sweet juice that all hornets live on.
import {
  HATCHING_SECONDS,
  juiceOf,
  NEST_YEAR,
  nextStorey,
  PLAYER_PREY,
  STOREY_XP,
  STOREYS,
  storeyOf,
} from '../shared/nest.ts';
import { lerp } from '../shared/rng.ts';
import { type SeasonCurve, valueInSeason } from './colony/seasons.ts';
import type { Entity } from './entity.ts';
import type { Game } from './game.ts';

/** What one prey gives: juice for everybody, energy for the one who has brought it, and experience. */
const JUICE_OF_PREY = 42;
const ENERGY_OF_PREY = 18;
const FEEDING_XP = 6;
/** A worker that falls leaves this much prey undone. Finished storeys stay. */
const PREY_OF_WORKER = 2;
/** The nest has as many workers as the settings say when it has this many storeys. */
const USUAL_STOREYS = 3;
/** Juice that runs in a second, in any nest and for every storey, the share that dries up, and what is lost in winter. */
const JUICE = 0.09;
const JUICE_PER_STOREY = 0.01;
const JUICE_LOSS = 0.0006;
const JUICE_LOSS_IN_WINTER = 0.5;
/** What bots bring without any players, for a world that begins in the middle of the year. */
const USUAL_PREY: SeasonCurve = [
  [0, 0],
  [NEST_YEAR.firstWorker, 0],
  [0.8, 2],
  [1.3, 10],
  [1.8, 27],
  [2.3, 42],
  [NEST_YEAR.lastWorker, 57],
  [4, 57],
];

/** What the players of the nest and the news are told. */
type NestEvent = 'founded' | 'grown' | 'ended';

export interface SavedNest {
  sugar: number;
  fed: number;
  /** The nest of an older server has no year and is founded again. */
  prey?: number;
  year?: number;
}

export class Nest {
  /** Juice of the larvae. */
  sugar = 60;
  /** Animals that were fed since the founding. */
  fed = 0;
  /** The same for the growth: those of players count more, and fallen workers are missing. */
  private prey = 0;
  /** Number of the year in which it was founded; null: there is no nest. */
  private year: number | null = null;
  /** The accounts that have brought prey since the last storey. */
  private readonly hunters = new Set<string>();
  private hatchesAt = 0;
  private readonly game: Game;

  constructor(game: Game) {
    this.game = game;
  }

  get storey(): number {
    return this.year === null ? 0 : storeyOf(this.prey);
  }
  /** 0..1: how much of the next storey is finished. */
  get growth(): number {
    return this.year === null ? 0 : nextStorey(this.prey);
  }

  /** How many hornets fly for it, players among them. */
  get workers(): number {
    const { season } = this.game.sky.calendar;
    const usual = this.game.bots.hornets;
    const hasWorkers = this.year !== null && season > NEST_YEAR.firstWorker && season < NEST_YEAR.lastWorker;
    return hasWorkers && usual ? Math.max(1, Math.round((this.storey * usual) / USUAL_STOREYS)) : 0;
  }

  // ---- the year ----

  /** Once per second. */
  step() {
    const { season, year } = this.game.sky.calendar;
    const isInSeason = season >= NEST_YEAR.founded && season < NEST_YEAR.end;
    // the end of an older nest has come while no server was running
    if (this.year !== null && this.year !== year) this.year = null;
    if (isInSeason && this.year === null) this.found(year, season);
    else if (!isInSeason && this.year !== null) this.end();
  }

  private found(year: number, season: number) {
    this.year = year;
    this.fed = 0;
    this.prey = Math.floor(valueInSeason(USUAL_PREY, season));
    this.hunters.clear();
    if (season < NEST_YEAR.firstWorker) this.tell('founded');
  }

  private end() {
    const { storey } = this;
    this.year = null;
    this.hunters.clear();
    this.tell('ended', storey);
  }

  /** `hunters`: the accounts that have earned something. */
  private tell(event: NestEvent, storey = this.storey, hunters?: ReadonlySet<string>) {
    const { game } = this;
    game.chat.tell('nest', `${event} ${storey}`);
    for (const { entity } of game.clients) {
      if (!entity?.isHornet || !entity.owner) continue;
      const isMine = hunters?.has(entity.owner.id);
      entity.client?.event({ t: 'nest', e: event, n: storey, ...(isMine && { xp: STOREY_XP }) });
      if (isMine) game.gain(entity, 'nurse', STOREY_XP);
    }
  }

  // ---- food ----

  /** Three times a second. */
  stepJuice(seconds: number) {
    const { storey } = this;
    const change = storey ? JUICE + JUICE_PER_STOREY * storey - this.sugar * JUICE_LOSS : -JUICE_LOSS_IN_WINTER;
    this.addJuice(change * seconds);
  }

  addJuice(amount: number) {
    this.sugar = Math.max(0, Math.min(juiceOf(this.storey), this.sugar + amount));
  }

  /** A hornet gives one prey to the larvae. */
  feed(hornet: Entity) {
    const { game } = this;
    hornet.prey = Math.max(0, hornet.prey - 1);
    hornet.energy = Math.min(100, hornet.energy + ENERGY_OF_PREY);
    this.addJuice(JUICE_OF_PREY);
    this.fed++;
    if (this.year !== null) this.grow(hornet);
    game.gain(hornet, 'nurse', FEEDING_XP);
    game.count(hornet, 'nestfood', 1);
  }

  private grow(hornet: Entity) {
    const before = this.storey;
    if (hornet.owner) this.hunters.add(hornet.owner.id);
    this.prey += hornet.owner ? PLAYER_PREY : 1;
    if (this.storey === before) return;
    this.tell('grown', this.storey, this.hunters);
    this.hunters.clear();
  }

  // ---- workers ----

  /** A worker has fallen. */
  lose() {
    if (this.year === null) return;
    this.prey = Math.max(STOREYS[this.storey - 1] ?? 0, this.prey - PREY_OF_WORKER);
  }

  /** Once per second while a worker is missing: whether the next one hatches now. */
  hatches(): boolean {
    const { time } = this.game;
    const size = (this.storey - 1) / (STOREYS.length - 1);
    this.hatchesAt ||= time + lerp(...HATCHING_SECONDS, size);
    if (time < this.hatchesAt) return false;
    this.hatchesAt = 0;
    return true;
  }
  /** Nobody is missing: the next loss takes the full time again. */
  rest() {
    this.hatchesAt = 0;
  }

  // ---- storage ----

  save(): SavedNest {
    const { sugar, fed, prey, year } = this;
    return { sugar, fed, ...(year !== null && { prey, year }) };
  }
  load({ sugar, fed, prey, year }: SavedNest) {
    this.sugar = sugar;
    if (year === undefined) return;
    this.year = year;
    this.fed = fed;
    this.prey = prey ?? 0;
  }
}
