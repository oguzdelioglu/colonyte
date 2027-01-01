// Nine years of the colony in fast motion, alone and with players who do nothing but nurse: does it survive every winter?
// node tests/sim/years.ts [years]          a table, exit code 1 if a colony starved or collapsed (about 40 s)
// SEED=1 [NURSES=6] node tests/sim/years.ts [years]   the course of one colony instead
import { Cell } from '../../shared/comb.ts';
import { simulateYears } from './colony-years.ts';

const SEEDS = [1, 2, 3, 4];
const NURSES = [0, 6, 40];
const DEFAULT_YEARS = 9;
const LOG_EVERY_S = 1200;
/** Levels of a full cell. */
const CELL_LEVELS = 15;

const inFullCells = (levels: number) => Math.round(levels / CELL_LEVELS);
const range = (from: number, to: number) => `${Math.round(from)}–${Math.round(to)}`;

/** Prints the state of one colony every 20 minutes. */
function watchOne(seed: number, years: number, nurses: number) {
  const { events } = simulateYears(seed, years, {
    nurses,
    onSample(colony, sky, elapsed) {
      if (elapsed % LOG_EVERY_S !== 0) return;
      console.log(
        `season ${sky.calendar.season.toFixed(2)}`,
        `population ${Math.round(colony.pop)}`,
        `honey ${inFullCells(colony.honey)}`,
        `nectar ${inFullCells(colony.nectar)}`,
        `pollen ${inFullCells(colony.pollen)}`,
        `brood ${colony.brood}`,
        `empty ${colony.count[Cell.clean]}`,
        `dirty ${colony.count[Cell.dirty]}`,
        `built ${colony.built}`,
        `hive ${colony.temp.toFixed(1)}°C`,
        `air ${sky.temp.toFixed(0)}°C`,
      );
    },
  });
  console.log('events:', events.join(', ') || 'none');
}

/** Every seed with every number of nurses. Returns whether all colonies came through. */
function compareAll(years: number): boolean {
  const rows = NURSES.flatMap((nurses) =>
    SEEDS.map((seed) => {
      const { events, emptySeconds, ...result } = simulateYears(seed, years, { nurses });
      const count = (name: string) => events.filter((event) => event === name).length;
      return {
        nurses,
        seed,
        population: range(result.minPopulation, result.maxPopulation),
        'full cells of food': range(inFullCells(result.minFood), inFullCells(result.maxFood)),
        'seconds without food': emptySeconds,
        swarms: count('swarm'),
        collapses: count('collapse'),
      };
    }),
  );
  console.table(rows);
  return rows.every((row) => !row.collapses && !row['seconds without food']);
}

const years = Number(process.argv[2] ?? DEFAULT_YEARS);
if (process.env.SEED) watchOne(Number(process.env.SEED), years, Number(process.env.NURSES ?? 0));
else if (!compareAll(years)) {
  console.error('A colony starved or collapsed.');
  process.exit(1);
}
