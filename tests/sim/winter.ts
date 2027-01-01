// What a winter has to offer: which duties of a bee can be done then, at which hours, and when something happens.
// Run: node tests/sim/winter.ts [winters]
import { DEADLY_TASKS, JOB_TASKS, WARMING } from '../../server/duty/catalog.ts';
import { possible } from '../../server/duty.ts';
import { DAY_S, JOBS, WINTER_S } from '../../shared/constants.ts';
import { createGame, MIDDLE_CELL, makeExperienced, Player } from '../unit/helpers.ts';

const STEP_SECONDS = 5;
const TICKS_PER_STEP = STEP_SECONDS * 30;
const winters = Number(process.argv[2] ?? 3);

const names = [
  ...JOBS.flatMap((job) => JOB_TASKS[job].map(([name]) => name)),
  ...DEADLY_TASKS.map(([name]) => name),
  WARMING[0],
];
const percent = (share: number) => `${Math.round(share * 100)} %`;

interface Winter {
  /** share of the time in which each duty can be done */
  shares: Map<string, number>;
  /** share of the duties that can be done at an average moment, by night and by day */
  byNight: number;
  byDay: number;
  events: string[];
  /** longest time without an event, in seconds */
  longestPause: number;
}

function simulate(seed: number): Winter {
  const game = createGame({ seed, season: 3, day: 0, bees: 12 });
  game.sky.force = null;
  const player = new Player(game).join();
  const bee = player.entity;
  game.emerge(bee);
  makeExperienced(bee);
  const counts = new Map<string, number>(names.map((name) => [name, 0]));
  const byHour = { night: [] as number[], day: [] as number[] };
  const events: string[] = [];
  let pause = 0;
  let longestPause = 0;
  const steps = WINTER_S / STEP_SECONDS;
  for (let step = 0; step < steps; step++) {
    // a healthy forager on the comb who knows a good patch
    game.stand(bee, game.world.cell(MIDDLE_CELL));
    Object.assign(bee, {
      age: 25,
      energy: 80,
      hp: 100,
      heat: 36,
      nectar: 0,
      pollen: 0,
      site: { x: 30, z: -480, sp: 6, q: 5 },
    });
    const before = game.events.current?.k;
    for (let tick = 0; tick < TICKS_PER_STEP; tick++) game.step();
    const now = game.events.current?.k;
    if (now && now !== before) events.push(`${now}@${Math.round((step * STEP_SECONDS) / 60)}`);
    pause = now ? 0 : pause + STEP_SECONDS;
    longestPause = Math.max(longestPause, pause);
    const open = names.filter((name) => possible(game, bee, name));
    for (const name of open) counts.set(name, counts.get(name)! + 1);
    (game.sky.night > 0.5 ? byHour.night : byHour.day).push(open.length / names.length);
  }
  const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
  return {
    shares: new Map([...counts].map(([name, count]) => [name, count / steps])),
    byNight: average(byHour.night),
    byDay: average(byHour.day),
    events,
    longestPause,
  };
}

const results = Array.from({ length: winters }, (_, index) => simulate(index + 1));
console.log(`${names.length} duties, ${winters} winters of ${WINTER_S / DAY_S} days`);
for (const [index, { shares, byNight, byDay, events, longestPause }] of results.entries()) {
  const possibleOnes = [...shares.values()].filter((share) => share > 0).length;
  console.log(
    `winter ${index + 1}: ${possibleOnes} of ${names.length} duties (${percent(possibleOnes / names.length)}), ` +
      `at an average moment ${percent(byDay)} by day and ${percent(byNight)} by night; ` +
      `events ${events.join(' ') || 'none'}, longest pause ${longestPause} s`,
  );
}
console.log('\nshare of the winter in which each duty can be done:');
for (const name of names) {
  const shares = results.map((result) => percent(result.shares.get(name)!).padStart(6));
  console.log(name.padEnd(12), ...shares);
}
