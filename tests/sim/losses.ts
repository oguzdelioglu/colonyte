// What a lost connection costs. Players gather in the meadow in every season, by day and by night, among hornets, spiders,
// frogs and birds. At some moment each of them loses the connection and comes back after a while. A bee that was well
// must be alive then, and as well as before.
// node tests/sim/losses.ts [losses]   a table, exit code 1 if a bee was harmed by it
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { Rng } from '../../shared/rng.ts';
import { HIVE } from '../../shared/world.ts';
import { advance, createGame, makeExperienced, Player, placeInAir } from '../unit/helpers.ts';

const DEFAULT_LOSSES = 1500;
const SCENES = [
  { name: 'spring morning', season: 0.5, day: 0.35, weather: 'fair' },
  { name: 'summer noon', season: 1.3, day: 0.45, weather: 'clear' },
  { name: 'summer storm', season: 1.6, day: 0.5, weather: 'storm' },
  { name: 'autumn evening', season: 2.4, day: 0.7, weather: 'overcast' },
  { name: 'summer night', season: 1.5, day: 0.95, weather: 'clear' },
  { name: 'winter noon', season: 3.1, day: 0.45, weather: 'snow' },
];
const PLAYERS = 24;
/** Players begin this far from the hive and above the ground, in cm: bots do not fly out at night or in the rain. */
const DISTANCE = [150, 1100] as const;
const HEIGHT = [15, 60] as const;
/** How long a player is in the game before the connection is lost, and away after it, in seconds. */
const PLAYED = [6, 40] as const;
const AWAY = [1, 90] as const;
/** The losses of a scene are spread over several worlds of this length, in seconds. */
const WORLD_SECONDS = 400;
const TICKS_PER_SECOND = 30;

interface Loss {
  hp: number;
  /** held, trapped, surrounded or wounded: what has begun takes its course */
  isInTrouble: boolean;
  life: number;
  lives: number;
  place: 'home' | 'meadow';
}

interface Guest {
  player: Player;
  bee: Entity;
  loss: Loss | null;
  nextAt: number;
}

const count = { losses: 0, meadow: 0, trouble: 0, harmed: 0, died: 0, diedInTrouble: 0 };
type Counts = typeof count;

/** Puts the bee somewhere in the meadow, from where a bot brain steers it. */
function sendOut({ rng, world }: Game, player: Player) {
  const angle = rng.range(0, 2 * Math.PI);
  const distance = rng.range(...DISTANCE);
  const x = HIVE.x + Math.sin(angle) * distance;
  const z = HIVE.z + Math.cos(angle) * distance;
  placeInAir(player.entity, x, Math.max(world.height(x, z), world.water(x, z)) + rng.range(...HEIGHT), z);
  player.playAs('forager');
}

function arrive(game: Game): Guest {
  const player = new Player(game).join({ name: 'Guest' });
  const bee = player.entity;
  makeExperienced(bee);
  game.emerge(bee);
  Object.assign(bee, { age: 22, energy: 90, hp: 100, heat: 37 });
  sendOut(game, player);
  return { player, bee, loss: null, nextAt: 0 };
}

function loseConnection(guest: Guest, counts: Counts) {
  const { bee, player } = guest;
  const { isInTrouble, hp, born, inside } = bee;
  const place = inside > 0.6 ? 'home' : 'meadow';
  guest.loss = { hp, isInTrouble, life: born, lives: bee.owner!.profile.meta.lives, place };
  counts.losses++;
  if (place === 'meadow') counts.meadow++;
  if (isInTrouble) counts.trouble++;
  player.leave();
}

/** The player opens the page again. Compares the bee with the one that was left behind. */
function comeBack(game: Game, guest: Guest, counts: Counts) {
  const loss = guest.loss!;
  const player = new Player(game).join({ name: 'Guest', token: guest.player.token });
  const hasDied = player.messages('missed').length > 0 || player.entity?.born !== loss.life;
  if (hasDied && loss.isInTrouble) counts.diedInTrouble++;
  else if (hasDied) counts.died++;
  else if (!loss.isInTrouble && player.entity.hp < loss.hp - 1) counts.harmed++;
  guest.loss = null;
  if (hasDied) {
    Object.assign(guest, arrive(game));
    return;
  }
  guest.player = player;
  guest.bee = player.entity;
  Object.assign(guest.bee, { energy: Math.max(60, guest.bee.energy), hp: Math.max(60, guest.bee.hp) });
  sendOut(game, player);
}

function simulateScene({ season, day, weather }: (typeof SCENES)[number], losses: number, seed: number): Counts {
  const counts = { ...count };
  const rng = new Rng(seed);
  for (let world = 0; counts.losses < losses; world++) {
    const game = createGame({ seed: seed + world, season, day, bees: 28, hornets: true, awayLimit: 0 });
    game.sky.force = weather;
    const guests = Array.from({ length: PLAYERS }, () => arrive(game));
    for (const guest of guests) guest.nextAt = rng.range(...PLAYED);
    for (let tick = 0; tick < WORLD_SECONDS * TICKS_PER_SECOND && counts.losses < losses; tick++) {
      for (const guest of guests) {
        if (!guest.loss) {
          // a life that ends while its player is there is another matter
          if (!guest.bee.alive) Object.assign(guest, arrive(game));
          guest.player.sendInput(tick);
        }
        if (game.time < guest.nextAt) continue;
        if (guest.loss) comeBack(game, guest, counts);
        else loseConnection(guest, counts);
        const [shortest, longest] = guest.loss ? AWAY : PLAYED;
        guest.nextAt = game.time + rng.range(shortest, longest);
      }
      game.step();
    }
    // those who are still away come back once more
    advance(game, 70);
    for (const guest of guests) if (guest.loss) comeBack(game, guest, counts);
  }
  return counts;
}

const losses = Number(process.argv[2] ?? DEFAULT_LOSSES);
const rows = SCENES.map((scene, index) => ({
  scene: scene.name,
  ...simulateScene(scene, Math.ceil(losses / SCENES.length), 100 * (index + 1)),
}));
console.table(rows);
const harmed = rows.reduce((sum, row) => sum + row.died + row.harmed, 0);
console.log(`${rows.reduce((sum, row) => sum + row.losses, 0)} lost connections, ${harmed} bees harmed by them`);
if (harmed) process.exit(1);
