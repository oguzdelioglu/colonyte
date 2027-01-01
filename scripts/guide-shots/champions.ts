// What is left of a week and of a year: the page with the champions, and the crown of the best player. This game begins
// with a database in which some weeks and years have already passed. All of its players are invented.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Finisher } from '../../server/hall.ts';
import { type Profile, Store } from '../../server/persist.ts';
import { countExperience, currentWeek } from '../../server/ranking.ts';
import { YEAR_S } from '../../shared/constants.ts';
import type { YearFigures } from '../../shared/results.ts';
import { director, HEALTHY_FORAGER, inPage } from '../film.ts';
import { DISPLAY_SIZE, type Picture, type Studio, showScene } from './studio.ts';

// ---- the past ----

/** The first one is the player in the pictures, and the champion of last week. */
const PLAYERS = ['Mira', 'Bumble', 'Zeynep', 'Vespa Rex', 'Nectarine', 'Ayaz', 'Honeydew', 'Luna', 'Propolis', 'Ada'];
/** Skill of the first one in this week. The others have less and less. */
const SKILL_THIS_WEEK = 1400;

/** A place: number of the player, points, and 1 for a hornet. */
type Place = readonly [player: number, points: number, kind?: number];
/** The best of the weeks before this one, the last one first. In some weeks nobody has played. */
const WEEKS: readonly Place[][] = [
  [
    [0, 41_250],
    [3, 38_700, 1],
    [6, 22_100],
    [5, 9000],
  ],
  [
    [1, 36_400],
    [0, 30_150],
    [7, 12_890],
  ],
  [
    [0, 28_300],
    [1, 27_900],
    [4, 8750],
  ],
  [],
  [
    [3, 18_950, 1],
    [8, 11_000],
    [9, 9100],
  ],
];
const FAMILIES = [
  { name: 'Papatya Tarlası', emblem: 2, color: 3 },
  { name: 'Night Foragers', emblem: 4, color: 2 },
];
const FAMILY_POINTS = 50_000;
const YEARS = 7;
/** The last one is so long over as the picture, which is taken in summer, needs (seconds). */
const SINCE_LAST_YEAR = 7500;

const figuresOf = (year: number): YearFigures => ({
  pop: 1850 + year * 60,
  honey: 61_000 + year * 2300,
  swarms: year % 3,
  queens: 1,
  won: 9 - (year % 4),
  lost: year % 3,
  foes: 14,
  storeys: 2 + (year % 4),
  prey: 40,
});

/** Each of them gets an account; the first one is the one the page plays with. */
function createPlayers(store: Store) {
  return PLAYERS.map((name, index) => {
    const profile: Profile = { name, bee: null, hornet: null, meta: { lives: index % 4, best: 0, seen: 0, inv: '' } };
    countExperience(profile, 0, 'forager', SKILL_THIS_WEEK / (index + 1));
    const account = store.keys.create();
    store.put(account.id, profile);
    return account;
  });
}

function foundFamilies(store: Store, members: readonly string[]): string[] {
  return FAMILIES.map((seal, index) => {
    const rest = { corner: index, founded: 0, points: 0, week: 0, weekPoints: 0, goal: null, reporters: [], taken: [] };
    const family = store.families.found({ ...seal, ...rest });
    const account = members[index]!;
    const member = { account, n: 1, kind: 0, joined: 0, seen: 0, points: 0, weekPoints: 0, share: 0 };
    // one without members would be removed
    store.families.put({ ...family, members: [member] });
    return String(family.id);
  });
}

/** Writes the database of this game and returns the key of the champion. */
function writePast(path: string): string {
  const store = new Store(path);
  const accounts = createPlayers(store);
  const ids = accounts.map(({ id }) => id);
  const families = foundFamilies(store, ids.slice(1));
  const finishers = (places: readonly Place[]): Finisher[] =>
    places.map(([player, points, kind = 0]) => ({ id: ids[player]!, points, kind }));
  const lastWeek = currentWeek() - 1;
  store.setWorld('week', lastWeek);
  for (const [ago, places] of WEEKS.entries()) store.hall.add('week', lastWeek - ago, finishers(places));
  for (const [ago, id] of families.entries())
    store.hall.add('family', lastWeek - 1 - ago, [{ id, kind: 0, points: FAMILY_POINTS }]);
  const lastEnd = Math.round(Date.now() / 1000) - SINCE_LAST_YEAR;
  for (let year = 1; year <= YEARS; year++) {
    const best = PLAYERS.map((_name, index) => [(index + year) % PLAYERS.length, 5200 - index * 1300] as const);
    store.hall.addYear(year, lastEnd - (YEARS - year) * YEAR_S, figuresOf(year));
    store.hall.add('year', year, finishers(best.slice(0, 3)));
  }
  store.close();
  return accounts[0]!.token;
}

// ---- the pictures ----

const PAGES = [
  { name: 'champions-tr', locale: 'tr-TR' },
  { name: 'champions-en', locale: 'en-US' },
];
const CROWN_SIZE = [960, 600] as const;
/** Skill for a place in the race of the running year. */
const SKILL_THIS_YEAR = 240;
/** Key of the account of the champion. */
let champion = '';
const database = join(tmpdir(), `colonyte-guide-${process.pid}.db`);

/** The panel of the league, open above the meadow. */
async function takePage(studio: Studio, { name, locale }: (typeof PAGES)[number]) {
  const page = await studio.openPlayer(locale, 'Mira', '&q=high', champion);
  const [width, height] = DISPLAY_SIZE;
  await page.setViewportSize({ width, height });
  const { command, teleport } = director(page);
  await command({ set: HEALTHY_FORAGER, taught: 1, duty: 'free', gain: SKILL_THIS_YEAR });
  await teleport(150, 32, -170);
  await page.waitForTimeout(2500);
  await page.evaluate('hud.fest.clear()');
  await page.keyboard.press('Tab');
  await page.click('.board [data-key=champions]');
  await page.waitForTimeout(1500);
  await studio.save(page, name);
  await page.context().close();
}

/** The bee of the player, from the side and a little from the front. */
function portraitView(game: any, _seconds: number) {
  const { x, y, z, hx, hz } = game.predictor.view;
  const length = Math.hypot(hx, hz) || 1;
  const [ahead, aside] = [hx / length, hz / length];
  const place = [x + (ahead - aside) * 2.6, y + 0.8, z + (aside + ahead) * 2.6];
  return [...place, x + ahead * 0.35, y + 0.2, z + aside * 0.35, 0.5];
}

/** The champion above the clover. */
async function takeCrown(studio: Studio) {
  const page = await studio.openGame('en-US', '', champion);
  const { command, teleport, evaluate } = director(page);
  await showScene(page, CROWN_SIZE);
  await command({ set: HEALTHY_FORAGER, taught: 1, duty: 'free' });
  await teleport(150, 32, -170);
  // towards the poppies
  await evaluate(`game.input.yaw=2.4;film.view=${inPage(portraitView)}`);
  await page.waitForTimeout(2500);
  await studio.save(page, 'crown');
  await page.context().close();
}

export const CHAMPIONS: Picture[] = [
  ...PAGES.map((page) => ({ name: page.name, take: (studio: Studio) => takePage(studio, page) })),
  { name: 'crown', take: takeCrown },
];

/** Writes the database with which the game of these pictures begins, and returns where it is. */
export function prepareChampions(): string {
  champion = writePast(database);
  return database;
}
