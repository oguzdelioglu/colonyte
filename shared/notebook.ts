// The notebook of the meadow: the first time of everything there is to find. Each entry is made once in the life of an
// account and gives points to its lineage, but none for the league.
import { Kind } from './constants.ts';
import { FLOWERS } from './world/flowers.ts';
import { ZONE_KEYS } from './world/zones.ts';

export const EVENT_KINDS = ['flow', 'ants', 'moths', 'swarm', 'robbers', 'storm', 'exodus', 'frost', 'mouse'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Everything that lives here besides the bees. */
export const CREATURES = [
  Kind.queen,
  Kind.hornet,
  Kind.spider,
  Kind.frog,
  Kind.bird,
  Kind.crab,
  Kind.mantis,
  Kind.dragonfly,
  Kind.lizard,
  Kind.moth,
  Kind.ant,
  Kind.grub,
  Kind.mouse,
] as const;
/** So near one has to come to get to know a creature, in cm. The large ones are seen from farther away. */
export const SIGHT = 70;
export const SIGHT_OF_LARGE = 140;

/** Special moments with their points. */
export const MOMENTS = {
  flight: 50,
  dance: 50,
  queen: 50,
  race: 50,
  haul: 50,
  surge: 50,
  nestfood: 50,
  rescue: 75,
  gold: 75,
  riposte: 75,
  escape: 75,
  wrestle: 75,
  prey: 75,
  loot: 75,
  ball: 100,
  fulllife: 100,
} as const;
export type MomentName = keyof typeof MOMENTS;
export const MOMENT_NAMES = Object.keys(MOMENTS) as MomentName[];

export type PageName = 'flower' | 'creature' | 'zone' | 'event' | 'season' | 'moment';

/** Points for an entry of each page. Those of the moments differ. */
const PAGE_POINTS: Record<Exclude<PageName, 'moment'>, number> = {
  flower: 20,
  creature: 40,
  zone: 25,
  event: 50,
  season: 50,
};
const SEASONS = 4;

/** Name of an entry, as it is stored: the page and what it is about. */
export const entryOf = (page: PageName, subject: number | string) => `${page}:${subject}`;

/** The pages with the subjects of their entries, in the order in which they are shown. */
export const PAGES: Record<PageName, readonly (number | string)[]> = {
  flower: FLOWERS.map((_, species) => species),
  creature: CREATURES,
  zone: ZONE_KEYS.map((_, zone) => zone),
  event: EVENT_KINDS,
  season: Array.from({ length: SEASONS }, (_, season) => season),
  moment: MOMENT_NAMES,
};
export const PAGE_NAMES = Object.keys(PAGES) as PageName[];

const POINTS = new Map<string, number>(
  PAGE_NAMES.flatMap((page) =>
    PAGES[page].map((subject): [string, number] => [
      entryOf(page, subject),
      page === 'moment' ? MOMENTS[subject as MomentName] : PAGE_POINTS[page],
    ]),
  ),
);
export const ENTRIES = POINTS.size;

/** Points of an entry, 0 when there is no such entry. */
export const entryPoints = (entry: string) => POINTS.get(entry) ?? 0;
/** Points of a notebook, which maps its entries to the day on which they were made. */
export const bookPoints = (book: Readonly<Record<string, number>>) =>
  Object.keys(book).reduce((sum, entry) => sum + entryPoints(entry), 0);
