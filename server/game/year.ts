// The year of the colony: who has worked how much in it, and what has happened. When winter begins it is written down,
// and the next year is counted from the beginning.
import { Kind } from '../../shared/constants.ts';
import { BEST_PLACES, MIN_YEAR_POINTS, type RunningYear, type YearFigures } from '../../shared/results.ts';
import { secondsOfYear } from '../../shared/seasons.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import type { Finisher } from '../hall.ts';
import { award, tellResults } from './results.ts';

const KEY = 'year';

/** What is counted besides the points. */
type Happening = 'swarms' | 'queens' | 'won' | 'lost' | 'foes';
type Counts = Record<Happening, number>;
const NOTHING: Counts = { swarms: 0, queens: 0, won: 0, lost: 0, foes: 0 };

interface Worker {
  points: number;
  /** how many of them as a hornet */
  hornet: number;
}

interface SavedYear {
  year: number;
  workers: [id: string, points: number, hornet: number][];
  counts: Counts;
  nest: { storeys: number; prey: number };
}

export class Year {
  private readonly game: Game;
  /** number of the year in the calendar */
  private year: number;
  /** and its own one, counted from the first year that was written down */
  private no: number;
  private workers = new Map<string, Worker>();
  private counts: Counts = { ...NOTHING };
  /** the nest of the hornets as it was last seen: the frost ends it before the year is over */
  private nest = { storeys: 0, prey: 0 };

  constructor(game: Game) {
    this.game = game;
    this.year = game.sky.calendar.year;
    this.no = game.store.hall.lastYear() + 1;
    const saved = game.store.world<SavedYear>(KEY);
    if (!saved) return;
    this.year = saved.year;
    this.workers = new Map(saved.workers.map(([id, points, hornet]) => [id, { points, hornet }]));
    this.counts = { ...NOTHING, ...saved.counts };
    this.nest = saved.nest;
  }

  save() {
    const workers = [...this.workers].map(([id, { points, hornet }]) => [id, Math.round(points), Math.round(hornet)]);
    this.game.store.setWorld(KEY, { year: this.year, workers, counts: this.counts, nest: this.nest });
  }

  // ---- what happens in it ----

  /** A player has earned points for the league. Children are in no ranking. */
  earn({ owner, isChild, isHornet }: Entity, points: number) {
    if (!owner || isChild) return;
    const worker = this.workers.get(owner.id) ?? { points: 0, hornet: 0 };
    worker.points += points;
    if (isHornet) worker.hornet += points;
    this.workers.set(owner.id, worker);
  }

  /** The account of a player is deleted. */
  erase(account: string) {
    if (this.workers.delete(account)) this.save();
  }

  count(what: Happening) {
    this.counts[what]++;
  }

  /** Once per second. */
  step() {
    const { nest, sky } = this.game;
    if (nest.storey) this.nest = { storeys: nest.storey, prey: nest.fed };
    if (sky.calendar.year !== this.year) this.end();
  }

  // ---- the end ----

  /** Everybody with enough points, the best one first. */
  private finishers(): Finisher[] {
    return [...this.workers]
      .filter(([, { points }]) => points >= MIN_YEAR_POINTS)
      .sort(([, a], [, b]) => b.points - a.points)
      .map(([id, { points, hornet }]) => ({ id, points, kind: hornet > points / 2 ? Kind.hornet : Kind.bee }));
  }

  private figures(): YearFigures {
    const { pop, honey } = this.game.colony.summary();
    return { pop, honey, ...this.counts, ...this.nest };
  }

  end() {
    const { no, game } = this;
    game.store.hall.addYear(no, Math.round(Date.now() / 1000), this.figures());
    award(game, 'year', no, this.finishers());
    this.year = game.sky.calendar.year;
    this.no++;
    this.workers.clear();
    this.counts = { ...NOTHING };
    this.nest = { storeys: 0, prey: 0 };
    this.save();
    game.chat.tell('year', String(no));
    tellResults(game, 'year', no);
  }

  // ---- questions ----

  /** The race so far, for an account or ''. */
  now(account: string): RunningYear {
    const { store } = this.game;
    const finishers = this.finishers();
    const top = finishers.slice(0, BEST_PLACES).map(({ id, kind, points }, index) => ({
      place: index + 1,
      name: (this.game.owned.get(id)?.owner?.profile ?? store.get(id))?.name ?? '',
      kind,
      points: Math.round(points),
      ...(id === account && { me: 1 as const }),
    }));
    const own = this.workers.get(account);
    const place = finishers.findIndex(({ id }) => id === account) + 1;
    const { total, passed } = secondsOfYear(this.game.now());
    return {
      no: this.no,
      left: Math.round((total - passed) / 60) * 60,
      top,
      me: own ? { place, points: Math.round(own.points) } : null,
    };
  }
}
