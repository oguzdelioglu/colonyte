// Bots make up for missing players: bees, hornets and the queen.
import { HORNET_RATIO, hornetCap, Kind } from '../../shared/constants.ts';
import { clamp } from '../../shared/rng.ts';
import { HIVE } from '../../shared/world.ts';
import { Brain, type Role } from '../bots.ts';
import type { Ent } from '../ent.ts';
import type { Game } from '../game.ts';
import { placeInNest, placeOnComb } from './placement.ts';

/** Share of the bots that each role should have. */
const ROLE_SHARES: [Role, number][] = [
  ['forager', 0.46],
  ['nurse', 0.18],
  ['guard', 0.16],
  ['builder', 0.11],
  ['cleaner', 0.09],
];
type AgeRange = readonly [from: number, to: number];
/** Age of a new bot, in bee days. Roles that are not listed get the age of a forager. */
const ROLE_AGES: Partial<Record<Role, AgeRange>> = {
  cleaner: [1, 3],
  nurse: [3, 11],
  builder: [12, 17],
  guard: [18, 21],
};
const FORAGER_AGE: AgeRange = [21, 36];

const QUEEN_SIDE = 2;
/** Bot hornets hunt from the end of spring until autumn, at most this many. */
const MAX_WILD_HORNETS = 2;
/** With more surplus bees than this, one may disappear in front of a player. */
const TOLERATED_SURPLUS = 6;
/** Nobody disappears within this distance of a player, in cm. */
const UNSEEN_DISTANCE = 70;

/** The role that is furthest below its share. */
function missingRole(game: Game): Role {
  const counts: Partial<Record<Role, number>> = {};
  let total = 0;
  for (const { bot, isBee, alive } of game.ents) {
    if (!bot || !isBee || !alive) continue;
    counts[bot.role] = (counts[bot.role] ?? 0) + 1;
    total++;
  }
  let missing: Role = 'forager';
  let greatestDeficit = -1e9;
  for (const [role, share] of ROLE_SHARES) {
    const deficit = share * (total + 1) - (counts[role] ?? 0);
    if (deficit > greatestDeficit) {
      greatestDeficit = deficit;
      missing = role;
    }
  }
  return missing;
}

/** `isAbroad`: a forager may start in the meadow instead of the hive. */
export function spawnBot(game: Game, kind: number, role?: Role, isAbroad = false): Ent {
  const ent = game.spawn(kind);
  if (kind === Kind.queen) becomeQueen(game, ent);
  else if (kind === Kind.hornet) becomeHornet(game, ent);
  else becomeWorker(game, ent, role ?? missingRole(game), isAbroad);
  return ent;
}

function becomeQueen(game: Game, queen: Ent) {
  queen.hp = queen.maxHp;
  queen.bot = new Brain(game, queen, 'queen');
  placeOnComb(game, queen, QUEEN_SIDE);
}

function becomeHornet(game: Game, hornet: Ent) {
  const { rng } = game;
  const brain = new Brain(game, hornet, 'hornet');
  hornet.bot = brain;
  hornet.age = rng.range(6, 28);
  placeInNest(game, hornet);
  brain.state = 'nest';
  brain.timer = rng.range(4, 26);
}

function becomeWorker(game: Game, bee: Ent, role: Role, isAbroad: boolean) {
  const { rng, sky } = game;
  const brain = new Brain(game, bee, role);
  bee.bot = brain;
  bee.age = rng.range(...(ROLE_AGES[role] ?? FORAGER_AGE));
  bee.energy = rng.range(60, 95);
  bee.jelly = rng.range(0.3, 0.9);
  bee.wax = rng.range(0.2, 0.7);
  bee.wear = clamp((bee.age - 18) / 46) * rng.range(0.5, 1);
  const isFlyingWeather = sky.night < 0.4 && sky.cal.season < 2.9 && sky.rain < 0.2;
  if (role === 'forager' && isAbroad && isFlyingWeather) placeInMeadow(game, bee);
  else placeOnComb(game, bee, brain.side);
}

/** Somewhere in front of the hive, in flight. */
function placeInMeadow({ rng, world }: Game, bee: Ent) {
  const { body } = bee;
  const angle = rng.range(0, 6.28);
  const distance = rng.range(90, 420);
  body.x = Math.cos(angle) * distance;
  body.z = HIVE.z + Math.abs(Math.sin(angle)) * distance + 90;
  body.y = world.height(body.x, body.z) + rng.range(24, 50);
}

/** Once per second: adds a bee, queen or hornet that is missing and withdraws a surplus one unseen.
 *  `atOnce`: adds all missing bees, for a new world. */
export function fillPopulation(game: Game, atOnce = false) {
  const wantedBees = Math.max(game.minBees, game.hornetPlayers * HORNET_RATIO);
  let bees = game.count2(Kind.bee);
  while (bees < wantedBees) {
    spawnBot(game, Kind.bee, undefined, atOnce);
    bees++;
    if (!atOnce) break;
  }
  if (bees > wantedBees) withdrawBee(game, bees - wantedBees);
  const hasQueen = game.ents.some((ent) => ent.kind === Kind.queen && ent.alive);
  if (game.colony.queenless <= 0 && !hasQueen) spawnBot(game, Kind.queen);
  adjustHornets(game, bees);
}

function withdrawBee(game: Game, surplus: number) {
  const isWatched = (ent: Ent) => {
    for (const { ent: player } of game.clients) {
      if (player && player.dist2(ent.body) < UNSEEN_DISTANCE * UNSEEN_DISTANCE) return true;
    }
    return false;
  };
  const isWithdrawable = (ent: Ent) => ent.bot && ent.isBee && !ent.owner && ent.up;
  const unseen = game.ents.find((ent) => isWithdrawable(ent) && !ent.holder && !ent.cling && !isWatched(ent));
  if (unseen) game.remove(unseen);
  else if (surplus > TOLERATED_SURPLUS) {
    const anyone = game.ents.find(isWithdrawable);
    if (anyone) game.remove(anyone);
  }
}

function adjustHornets(game: Game, bees: number) {
  const wanted = wantedBotHornets(game, bees);
  const present = game.count2(Kind.hornet, (ent) => !ent.owner);
  if (present < wanted) {
    spawnBot(game, Kind.hornet);
    return;
  }
  if (present === wanted) return;
  const resting = game.ents.find(
    (ent) => ent.isHornet && ent.bot && !ent.owner && ent.inside > 0.5 && !ent.clingers.size,
  );
  if (resting) game.remove(resting);
}

function wantedBotHornets(game: Game, bees: number): number {
  if (!game.hasHornets) return 0;
  const { season } = game.sky.cal;
  const inSeason = season > 0.9 && season < 2.8 ? MAX_WILD_HORNETS : 0;
  const allowed = hornetCap(Math.max(bees, game.minBees));
  return Math.max(0, Math.min(inSeason, allowed) - game.hornetPlayers);
}
