// Takes the pictures of the guide: with the real server and the real engine. No sound, no window.
// node scripts/guide-shots.ts [name,name,…]   → client/src/guide/img/<name>.webp (needs cwebp)
// Environment: OUTPUT, another directory for the pictures
import { mkdirSync, rmSync } from 'node:fs';
import { launch } from './browser.ts';
import { ACTIVITIES } from './guide-shots/activities.ts';
import { CHAMPIONS, prepareChampions } from './guide-shots/champions.ts';
import { LINEAGE } from './guide-shots/lineage.ts';
import { DISPLAYS, STILLS } from './guide-shots/stills.ts';
import { OUTPUT, type Picture, RAW, Studio } from './guide-shots/studio.ts';
import { DAY_TASKS, NIGHT_TASKS } from './guide-shots/tasks.ts';
import { TWO_PLAYERS } from './guide-shots/two-players.ts';
import { AUTUMN, SPRING, WINTER } from './guide-shots/year.ts';
import { offsetFor, stage } from './stage.ts';
import { exitAfter } from './timeout.ts';

const TIME_LIMIT_MS = 600_000;
const DATABASE_FILES = ['', '-wal', '-shm'];

/** Pictures that are taken in the same game, at one moment of the year (0..4) and of the day (0..1). */
interface Session {
  season: number;
  day: number;
  pictures: Picture[];
  /** So many at the same time. More than one only if none of them changes the world for the others. */
  atOnce?: number;
  /** Writes the database with which the game begins, and returns where it is. */
  prepare?: () => string;
}

const SUMMER = { season: 1.38, day: 0.38 };
const SESSIONS: Session[] = [
  { ...SUMMER, pictures: STILLS, atOnce: 3 },
  { ...SUMMER, pictures: DISPLAYS },
  { ...SUMMER, pictures: [...TWO_PLAYERS, ...ACTIVITIES, ...DAY_TASKS, ...LINEAGE] },
  { ...SUMMER, day: 0.9, pictures: NIGHT_TASKS },
  { ...SUMMER, pictures: CHAMPIONS, prepare: prepareChampions },
  { season: 0.8, day: 0.34, pictures: SPRING },
  { season: 2.3, day: 0.45, pictures: AUTUMN },
  { season: 3.3, day: 0.5, pictures: WINTER },
];

async function takeSession({ season, day, pictures, atOnce = 1, prepare }: Session) {
  const database = prepare?.();
  const env = { TIME_OFFSET: String(offsetFor(season, day)), ...(database ? { DB: database } : {}) };
  const [game, browser] = await Promise.all([stage(env), launch(true)]);
  const studio = new Studio(browser, game.url);
  const waiting = [...pictures];
  const work = async () => {
    for (let picture = waiting.shift(); picture; picture = waiting.shift()) {
      const { name, take } = picture;
      await take(studio).catch((error) => console.log(name, String(error.message).split('\n')[0]));
    }
  };
  try {
    await Promise.all(Array.from({ length: atOnce }, work));
  } finally {
    await browser.close();
    await game.close();
    for (const suffix of database ? DATABASE_FILES : []) rmSync(database + suffix, { force: true });
  }
  if (studio.errors.length) console.log('console:', studio.errors.slice(0, 4).join('\n').slice(0, 800));
}

const only = (process.argv[2] ?? '').split(',').filter(Boolean);
mkdirSync(OUTPUT, { recursive: true });
mkdirSync(RAW, { recursive: true });
exitAfter(TIME_LIMIT_MS);
for (const session of SESSIONS) {
  const pictures = session.pictures.filter(({ name }) => !only.length || only.includes(name));
  if (pictures.length) await takeSession({ ...session, pictures });
}
console.log('done');
process.exit(0);
