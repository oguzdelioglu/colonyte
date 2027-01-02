// What a bee gets to do: how much of it is outside, how varied it is, and how often each task comes up, at every age, by day
// and by night, in every season. Nothing is played, so every task counts as done at once.
// Run: node tests/sim/tasks.ts [tasks]. The exit code is 1 when a bee has too much or too little to do at home.
import { findTask, isOutside } from '../../server/duty/catalog.ts';
import { PLAIN } from '../../server/duty/lessons.ts';
import { nextDuty } from '../../server/duty.ts';
import { Cell } from '../../shared/comb.ts';
import { isSceneTask } from '../../shared/scenes.ts';
import { advance, createGame, MIDDLE_CELL, makeExperienced, Player } from '../unit/helpers.ts';

const tasks = Number(process.argv[2] ?? 1000);
const AGES = { cleaner: 1.5, nurse: 7, builder: 15, guard: 19, forager: 30 };
const SEASONS = { spring: 0.7, summer: 1.5, autumn: 2.4, winter: 3.4 };
const HOURS = { day: 0.45, night: 0.95 };
/** So much has to be outside, except in winter, when the cold keeps the bees at home. */
const WANTED = { from: 0.65, to: 0.75 };

const percent = (share: number) => `${Math.round(share * 100)} %`.padStart(5);

interface Result {
  outside: number;
  lively: number;
  /** tasks that ask for the same with the hands as the one before */
  sameMotion: number;
  counts: Map<string, number>;
}

function simulate(season: number, day: number, age: number): Result {
  const game = createGame({ season, day, bees: 14, hornets: true });
  const player = new Player(game).join();
  const { entity } = player;
  game.emerge(entity);
  makeExperienced(entity);
  // the sky of this hour
  advance(game, 1, [player]);
  while (entity.duty!.step !== PLAIN) nextDuty(game, entity);
  // there is something to do everywhere
  game.colony.gate = 0.2;
  for (let cell = 0; cell < 60; cell++) game.colony.set(MIDDLE_CELL + cell, Cell.dirty, 0);
  for (let cell = 60; cell < 90; cell++) game.colony.set(MIDDLE_CELL + cell, Cell.worn, 0);
  Object.assign(entity, { age, energy: 80, hp: 100, heat: 36, site: { x: 30, z: -480, sp: 6, q: 5 } });
  const counts = new Map<string, number>();
  let sameMotion = 0;
  let before = '';
  for (let i = 0; i < tasks; i++) {
    nextDuty(game, entity);
    const { k } = entity.duty!;
    counts.set(k, (counts.get(k) ?? 0) + 1);
    if (findTask(k) && findTask(k)?.motion === findTask(before)?.motion) sameMotion++;
    before = k;
  }
  const shareOf = (isCounted: (name: string) => boolean) =>
    [...counts].reduce((sum, [name, count]) => sum + (isCounted(name) ? count : 0), 0) / tasks;
  return { outside: shareOf(isOutside), lively: shareOf(isSceneTask), sameMotion, counts };
}

let isFine = true;
console.log(`${tasks} tasks each\n`);
console.log('                            outside  lively  same again  tasks');
for (const [season, time] of Object.entries(SEASONS))
  for (const [hour, day] of Object.entries(HOURS))
    for (const [job, age] of Object.entries(AGES)) {
      const { outside, lively, sameMotion, counts } = simulate(time, day, age);
      const isWanted = outside >= WANTED.from && outside <= WANTED.to && !sameMotion;
      if (!isWanted && season !== 'winter') isFine = false;
      const names = [...counts].sort(([, a], [, b]) => b - a).map(([name, count]) => `${name} ${count}`);
      console.log(
        `${isWanted ? ' ' : '!'} ${season.padEnd(7)} ${hour.padEnd(6)} ${job.padEnd(8)}  ${percent(outside)}   ${percent(lively)}  ${String(sameMotion).padStart(6)}     ${names.join(', ')}`,
      );
    }
process.exit(isFine ? 0 : 1);
