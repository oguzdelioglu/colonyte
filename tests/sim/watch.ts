// Watches a world of bots in fast motion: where they are and what they do, how much work is done, who dies of what.
// node tests/sim/watch.ts [seconds] [season 0..4] [time of day 0..1] [seed]
import type { Entity } from '../../server/entity.ts';
import { Game } from '../../server/game.ts';
import { HIVE } from '../../shared/world.ts';
import { epochFor } from '../unit/helpers.ts';

const TICKS_PER_SECOND = 30;
/** Number of times the state is printed. */
const PRINTS = 6;
/** Bees farther from the hive than this are counted as far away. */
const FAR_AWAY = 900;

type Counts = Record<string, number>;
const add = (counts: Counts, key: string, amount = 1) => {
  counts[key] = (counts[key] ?? 0) + amount;
};

/** Counts every death by kind, role and cause. */
function countDeaths(game: Game) {
  const deaths: Counts = {};
  const die = game.die.bind(game);
  game.die = (entity, killer) => {
    if (entity.alive) add(deaths, `${entity.kind}:${entity.bot?.role ?? 'player'}:${entity.cause}`);
    die(entity, killer);
  };
  return deaths;
}

/** Adds up what all bees do, by the kind of work. */
function countWork(game: Game) {
  const work: Counts = {};
  const count = game.count.bind(game);
  game.count = (entity, kind, amount) => {
    add(work, kind, amount);
    count(entity, kind, amount);
  };
  return work;
}

const describeBot = ({ bot, body, inside }: Entity) =>
  `${bot!.role}/${bot!.state}/${inside > 0.5 ? 'inside' : 'outside'}/mode ${body.mode}`;

function printState(game: Game, seconds: number) {
  const { sky, colony } = game;
  const bots: Counts = {};
  for (const entity of game.entities) if (entity.bot) add(bots, describeBot(entity));
  console.log(
    `— ${seconds.toFixed(0)} s, season ${sky.calendar.season.toFixed(2)}, day ${sky.calendar.day.toFixed(2)}, weather ${sky.name} ${sky.temp.toFixed(0)} °C, hive ${colony.temp.toFixed(1)} °C`,
  );
  const parts = Object.entries(bots)
    .sort()
    .map(([description, count]) => `${description}:${count}`);
  console.log('  ', parts.join('  '));
}

function watch(seconds: number, season: number, day: number, seed: number) {
  const game = new Game({ seed, epoch: epochFor(season, day) });
  const deaths = countDeaths(game);
  const work = countWork(game);
  const ticks = seconds * TICKS_PER_SECOND;
  const ticksPerPrint = Math.floor(ticks / PRINTS);
  const startedAt = performance.now();
  for (let tick = 1; tick <= ticks; tick++) {
    game.step();
    if (tick % ticksPerPrint === 0) printState(game, tick / TICKS_PER_SECOND);
  }
  const millisecondsPerTick = (performance.now() - startedAt) / ticks;
  const roundedWork = Object.entries(work).map(([kind, amount]) => [kind, Number(amount.toFixed(1))]);
  const farAway = game.entities.filter(
    ({ isBee, body }) => isBee && Math.hypot(body.x - HIVE.x, body.z - HIVE.z) > FAR_AWAY,
  );
  console.log('work', Object.fromEntries(roundedWork));
  console.log('deaths', deaths);
  console.log('average tick', millisecondsPerTick.toFixed(3), 'ms');
  console.log('far away', farAway.length, 'nest', game.nest.save(), 'colony', game.colony.summary());
}

const [, , seconds = '300', season = '1.2', day = '0.35', seed = '1'] = process.argv;
watch(Number(seconds), Number(season), Number(day), Number(seed));
