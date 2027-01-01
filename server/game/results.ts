// A week of the league or a year of the colony is over: the places are written down, the best ones get points for their
// lineage, and everybody hears of it, at once or at the next visit.
import { REPORTS_TO_HIDE } from '../../shared/family.ts';
import {
  type Champion,
  type Contest,
  type Outcome,
  type Past,
  prizeFor,
  SHOWN_WEEKS,
  SHOWN_YEARS,
  type YearOutcome,
} from '../../shared/results.ts';
import type { Client } from '../client.ts';
import type { Owner } from '../entity.ts';
import type { Game } from '../game.ts';
import type { Finisher } from '../hall.ts';
import { reward } from './goals.ts';

/** Writes the places down, the best one first, and gives the prizes. */
export function award(game: Game, contest: Contest, no: number, finishers: readonly Finisher[]) {
  game.store.hall.add(contest, no, finishers);
  for (const [index, { id }] of finishers.entries()) {
    const prize = prizeFor(contest, index + 1);
    if (!prize) return;
    const here = game.owned.get(id)?.owner;
    if (here) reward(here.profile, prize);
    else game.store.accounts.change(id, (profile) => reward(profile, prize));
  }
}

/** The best ones of a contest, for somebody who may be one of them. */
const bestFor = (rows: readonly (Champion & { id: string })[], own: string): Champion[] =>
  rows.map(({ id, place, name, kind, points }) => ({ place, name, kind, points, ...(id === own && { me: 1 }) }));

function outcomeFor(game: Game, contest: Contest, no: number, { id, profile }: Owner): Outcome {
  const { hall } = game.store;
  const { place = 0, points = 0 } = hall.placeOf(contest, no, id) ?? {};
  return {
    no,
    place,
    points,
    players: hall.countPlaces(contest, no),
    prize: prizeFor(contest, place),
    // children read no names of strangers
    top: profile.meta.child ? [] : bestFor(hall.best(contest, no, no), id),
  };
}

function yearFor(game: Game, no: number, owner: Owner): YearOutcome | undefined {
  const { hall } = game.store;
  const figures = hall.figuresOf(no);
  if (!figures) return undefined;
  const isRecord = no > 1 && figures.honey > hall.mostHoney(no);
  return { ...outcomeFor(game, 'year', no, owner), figures, ...(isRecord && { record: 1 }) };
}

/** Everybody in the game hears of a week in which they have a place, and of every year. */
export function tellResults(game: Game, contest: Contest, no: number) {
  for (const client of game.clients) {
    const owner = client.entity?.owner;
    if (!owner) continue;
    const week = contest === 'week' ? outcomeFor(game, contest, no, owner) : undefined;
    const year = contest === 'year' ? yearFor(game, no, owner) : undefined;
    if (!week?.place && !year) continue;
    client.raw({ t: 'results', week, year });
    game.store.hall.setTold(contest, owner.id);
  }
}

/** Somebody has come back: what the last week and the last year with this player have brought. */
export function tellMissedResults(game: Game, client: Client, owner: Owner) {
  const { hall } = game.store;
  const week = hall.untold('week', owner.id);
  const year = hall.untold('year', owner.id);
  if (week === null && year === null) return;
  client.raw({
    t: 'results',
    week: week === null ? undefined : outcomeFor(game, 'week', week, owner),
    year: year === null ? undefined : yearFor(game, year, owner),
    missed: 1,
  });
  hall.setTold('week', owner.id);
  hall.setTold('year', owner.id);
}

/** The best of the last weeks and years, as the page with the champions shows them. `id`: who asks, or ''. */
export function pastFor(game: Game, id: string): Past {
  const { hall } = game.store;
  const { closed } = game.weeks;
  const from = closed - SHOWN_WEEKS + 1;
  const ofWeeks = Map.groupBy(hall.best('week', from, closed), ({ no }) => no);
  const families = new Map(hall.bestFamilies(from).map((family) => [family.no, family]));
  const years = hall.years(SHOWN_YEARS);
  const ofYears = Map.groupBy(hall.best('year', years.at(-1)?.no ?? 0), ({ no }) => no);
  const familyOf = (no: number) => {
    const family = families.get(no);
    if (!family) return null;
    const { name, emblem, color, points, reports } = family;
    return { name: reports < REPORTS_TO_HIDE ? name : '', emblem, color, points };
  };
  return {
    now: game.year.now(id),
    weeks: [...ofWeeks].map(([no, rows]) => ({ no, top: bestFor(rows, id), family: familyOf(no) })),
    years: years.map(({ no, at, figures }) => ({ no, at, figures, top: bestFor(ofYears.get(no) ?? [], id) })),
    trophies: id ? hall.trophiesOf(id) : null,
  };
}
