// Bots make up for missing players: bees, hornets and the queen.
import { HORNET_RATIO, hornetCap, Kind } from '../../shared/constants.ts';
import { clamp } from '../../shared/rng.ts';
import { HIVE } from '../../shared/world.ts';
import { chooseBotName } from '../bots/names.ts';
import { Brain, type Role } from '../bots.ts';
import { USUAL_CARE } from '../colony.ts';
import type { Entity } from '../entity.ts';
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
/** With more surplus bees than this, one may disappear in front of a player. */
const TOLERATED_SURPLUS = 6;
/** Nobody disappears within this distance of a player, in cm. */
const UNSEEN_DISTANCE = 70;

/** The role that is furthest below its share. */
function missingRole(game: Game): Role {
  const counts: Partial<Record<Role, number>> = {};
  let total = 0;
  for (const { bot, isBee, isFledgling, alive } of game.entities) {
    if (!bot || !isBee || !alive || isFledgling) continue;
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
export function spawnBot(game: Game, kind: number, role?: Role, isAbroad = false): Entity {
  const entity = game.spawn(kind);
  if (kind === Kind.queen) becomeQueen(game, entity);
  else if (kind === Kind.hornet) becomeHornet(game, entity);
  else becomeWorker(game, entity, role ?? missingRole(game), isAbroad);
  return entity;
}

function becomeQueen(game: Game, queen: Entity) {
  const { cradle } = game.colony.succession;
  queen.hp = queen.maxHp;
  queen.energy = USUAL_CARE * 100;
  queen.bot = new Brain(game, queen, 'queen');
  // a young one climbs out of the cell in which she has grown up
  if (cradle >= 0) game.stand(queen, game.world.cell(cradle));
  else placeOnComb(game, queen, QUEEN_SIDE);
}

const HORNET_AGE: AgeRange = [6, 28];

function becomeHornet(game: Game, hornet: Entity) {
  const { rng } = game;
  const brain = new Brain(game, hornet, 'hornet');
  hornet.bot = brain;
  hornet.age = rng.range(...HORNET_AGE);
  placeInNest(game, hornet);
  brain.state = 'nest';
  brain.timer = rng.range(4, 26);
}

/** A hornet that does not come from the nest: it lies in wait for a swarm, in the air at this place. */
export function spawnRaider(game: Game, x: number, y: number, z: number): Entity {
  const hornet = game.spawn(Kind.hornet);
  const brain = new Brain(game, hornet, 'hornet');
  hornet.bot = brain;
  hornet.age = game.rng.range(...HORNET_AGE);
  Object.assign(hornet.body, { x, y, z });
  brain.isRaider = true;
  brain.state = 'hunt';
  return hornet;
}

function becomeWorker(game: Game, bee: Entity, role: Role, isAbroad: boolean) {
  const { rng, sky } = game;
  const brain = new Brain(game, bee, role);
  bee.bot = brain;
  bee.age = rng.range(...(ROLE_AGES[role] ?? FORAGER_AGE));
  bee.energy = rng.range(60, 95);
  bee.jelly = rng.range(0.3, 0.9);
  bee.wax = rng.range(0.2, 0.7);
  bee.wear = clamp((bee.age - 18) / 46) * rng.range(0.5, 1);
  const isFlyingWeather = sky.night < 0.4 && sky.calendar.season < 2.9 && sky.rain < 0.2;
  if (role === 'forager' && isAbroad && isFlyingWeather) placeInMeadow(game, bee);
  else placeOnComb(game, bee, brain.side);
}

/** Somewhere in front of the hive, in flight. */
function placeInMeadow({ rng, world }: Game, bee: Entity) {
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
  let bees = game.countAlive(Kind.bee, isMember);
  while (bees < wantedBees) {
    spawnBot(game, Kind.bee, undefined, atOnce);
    bees++;
    if (!atOnce) break;
  }
  if (bees > wantedBees) withdrawBee(game, bees - wantedBees);
  const hasQueen = game.entities.some((entity) => entity.kind === Kind.queen && entity.alive);
  if (game.colony.succession.hasQueen && !hasQueen) spawnBot(game, Kind.queen);
  adjustHornets(game, bees, atOnce);
  adjustNames(game, atOnce);
}

/** Young bees on their first flight are not missed afterwards. They come and go with a task. */
const isMember = ({ isFledgling }: Entity) => !isFledgling;

/** Bots that are not on the way home for a player who has disconnected. */
const isFreeBot = (entity: Entity) =>
  !!entity.bot && !entity.owner && entity.alive && !entity.isRival && isMember(entity);

/** Gives names to all hornets and to as many bees as wanted, foragers first: they are seen most. */
function adjustNames(game: Game, atOnce: boolean) {
  const taken = new Set(game.entities.map(({ name }) => name));
  const nameIt = (entity: Entity) => {
    entity.name = chooseBotName(entity.isHornet, taken, (names) => game.rng.pick(names));
    taken.add(entity.name);
  };
  for (const entity of game.entities) if (entity.isHornet && isFreeBot(entity) && !entity.name) nameIt(entity);
  const bees = game.entities.filter((entity) => entity.isBee && isFreeBot(entity));
  const named = bees.filter(({ name }) => name);
  const missing = game.bots.named - named.length;
  if (missing < 0) named[0]!.name = '';
  const nameless = bees.filter(({ name }) => !name);
  const isForager = ({ bot }: Entity) => bot!.role === 'forager';
  nameless.sort((a, b) => Number(isForager(b)) - Number(isForager(a)));
  for (const bee of nameless.slice(0, atOnce ? Math.max(0, missing) : Math.min(1, Math.max(0, missing)))) nameIt(bee);
}

function withdrawBee(game: Game, surplus: number) {
  const isWatched = (entity: Entity) => {
    for (const { entity: player } of game.clients) {
      if (player && player.distanceSquaredTo(entity.body) < UNSEEN_DISTANCE * UNSEEN_DISTANCE) return true;
    }
    return false;
  };
  const isWithdrawable = (entity: Entity) =>
    entity.bot && entity.isBee && !entity.owner && entity.isOnFeet && isMember(entity);
  const unseen = game.entities
    .filter((entity) => isWithdrawable(entity) && !entity.holder && !entity.cling && !isWatched(entity))
    .sort((a, b) => Number(!!a.name) - Number(!!b.name))[0];
  if (unseen) game.remove(unseen);
  else if (surplus > TOLERATED_SURPLUS) {
    const anyone = game.entities.find(isWithdrawable);
    if (anyone) game.remove(anyone);
  }
}

/** The workers of the nest. Another one only takes the place of a fallen one after minutes. */
function adjustHornets(game: Game, bees: number, atOnce: boolean) {
  const wanted = wantedBotHornets(game, bees);
  const present = game.countAlive(Kind.hornet, (entity) => !entity.owner);
  if (present < wanted) {
    if (atOnce) for (let missing = wanted - present; missing > 0; missing--) spawnBot(game, Kind.hornet);
    else if (game.nest.hatches()) spawnBot(game, Kind.hornet);
    return;
  }
  game.nest.rest();
  if (present === wanted) return;
  const resting = game.entities.find(
    (entity) => entity.isHornet && entity.bot && !entity.owner && entity.inside > 0.5 && !entity.clingers.size,
  );
  if (resting) game.remove(resting);
}

function wantedBotHornets(game: Game, bees: number): number {
  if (!game.hasHornets) return 0;
  const allowed = hornetCap(Math.max(bees, game.minBees));
  return Math.max(0, Math.min(game.nest.workers, allowed) - game.hornetPlayers);
}
