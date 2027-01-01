// The section about the honey league: points, tiers and titles, and what is left of a week and of a year of the colony when
// they are over. Numbers come from the rules, tiers and titles have the names of the game.
import { YEAR_S } from '../../../../shared/constants.ts';
import { MIN_FAMILY_POINTS, RANKED_FAMILY_SIZE } from '../../../../shared/family.ts';
import { lastPlaceOf, MIN_POINTS, POINTS_PER_XP, TIERS, TITLE_POINTS, type Tier } from '../../../../shared/ranking.ts';
import {
  BEST_PLACES,
  CONTESTS,
  MIN_YEAR_POINTS,
  PRIZES,
  prizeFor,
  SHOWN_WEEKS,
  SHOWN_YEARS,
} from '../../../../shared/results.ts';
import { definitions, figure, heading, image, paragraphs, table } from './html.ts';
import type { Text } from './text.ts';

const SECONDS_PER_HOUR = 3600;
/** The colours of the badges, see ui/styles/league.css. */
const TIER_COLORS: Record<Tier, string> = {
  throne: '#ffc93f',
  crown: '#e6e9ec',
  royal: '#c9a4ff',
  gold: '#f0b429',
  silver: '#bcc8cf',
  bronze: '#c58a5c',
};

const places = (from: number, to: number) => (from === to ? String(from) : `${from}–${to}`);

/** The six tiers in their colours, with the places that belong to them. */
function tierTable({ g, rich, game }: Text): string {
  const rows = TIERS.map(({ key, from }, index) => {
    const sign = `<i class="tier" style="--tier:${TIER_COLORS[key]}"></i>`;
    return [sign + rich(game.tiers[key]), places(from, lastPlaceOf(index))];
  });
  return table([g('league.tier'), g('league.places')], rows);
}

/** Points for the lineage by place: each of the best places, and then those that get the same. */
function prizeTable({ g, number }: Text): string {
  const row = (from: number, to = from) => [
    places(from, to),
    ...CONTESTS.map((contest) => (prizeFor(contest, from) ? number(prizeFor(contest, from)) : '–')),
  ];
  const best = Array.from({ length: BEST_PLACES }, (_, index) => row(index + 1));
  return table(
    [g('league.places'), g('league.prizeOfWeek'), g('league.prizeOfYear')],
    [...best, row(BEST_PLACES + 1, PRIZES.week.until)],
    'num',
  );
}

export function leagueSection(text: Text): string {
  const { g, t, game, number, rich, language } = text;
  const titles = game.titles.list.map((title, index) => [rich(title), number(TITLE_POINTS[index] ?? 0)] as const);
  const periods = definitions([
    [t('league.week'), g('league.week')],
    [t('league.all'), g('league.all')],
    [t('family.league'), g('league.families', { members: RANKED_FAMILY_SIZE, points: MIN_FAMILY_POINTS })],
    [t('results.title'), g('league.champions', { weeks: SHOWN_WEEKS, years: SHOWN_YEARS })],
  ]);
  const year = { n: YEAR_S / SECONDS_PER_HOUR, points: MIN_YEAR_POINTS };
  return (
    paragraphs(g('league.intro', { points: POINTS_PER_XP })) +
    periods +
    paragraphs(g('league.enter', { n: MIN_POINTS }), g('league.panel'), g('league.tiers')) +
    tierTable(text) +
    paragraphs(g('league.titles')) +
    table([g('league.title'), g('lineage.points')], titles, 'num') +
    heading('champions', g('league.resultsTitle')) +
    paragraphs(g('league.results')) +
    figure(image('crown', g('league.crownAlt'), 960, 600), g('league.crownCaption')) +
    paragraphs(g('league.year', year)) +
    figure(image(`champions-${language}`, g('league.championsAlt'), 1600, 900), g('league.championsCaption')) +
    paragraphs(g('league.prizes')) +
    prizeTable(text)
  );
}
