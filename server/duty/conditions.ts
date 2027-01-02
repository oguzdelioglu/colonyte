// Whether a duty can be done right now. Nobody is sent to the flowers at night or to larvae in winter.
import { Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Kind } from '../../shared/constants.ts';
import type { Obstacle } from '../../shared/joint.ts';
import { isWinter } from '../../shared/seasons.ts';
import { blooms } from '../../shared/wild.ts';
import { Surface } from '../../shared/world.ts';
import { RESIN_TRACE } from '../acts/hints.ts';
import { type Entity, MIN_SITE_YIELD } from '../entity.ts';
import { hasRoomForGuests } from '../game/guests.ts';
import type { Game } from '../game.ts';
import { areWebsUp } from '../hazards/webs.ts';
import { FLOWER_FIELDS } from '../zones.ts';
import { SPECIES_TO_TASTE, TARGET_ANIMAL } from './catalog.ts';

/** Below this temperature outside no flight is asked for, in °C. */
const MIN_FLIGHT_TEMPERATURE = -2;
/** From this temperature on there is work outside, and in winter, when the sun of a mild day has to do, in °C. */
const WARM_ENOUGH = 10;
const MILD_WINTER_DAY = 5;
/** Work at the entrance, and carrying waste out, in °C. */
const MIN_WATCH_TEMPERATURE = 2;
const MIN_CARRYING_TEMPERATURE = 3;
/** Fresh air for the hive, and the first flight of young bees, in °C. */
const MIN_FANNING_TEMPERATURE = 7;
const MIN_FLEDGLING_TEMPERATURE = 9;
/** The season in which the flowers of the year are gone (0..4). */
const LATE = 2.9;
/** The first flight is asked for down to this temperature, which only a winter night with rain falls below, °C. */
const MIN_FIRST_FLIGHT_TEMPERATURE = -5;
/** From this much rain on (0..1) not even the first flight is asked for. */
const HEAVY_RAIN = 0.5;

type Condition = (game: Game, entity: Entity) => boolean;

/** A field is worth a duty when it has more open flowers than this. */
const MIN_FIELD_BLOOMS = 25;
/** Honey is given away only while the colony has more than this (cell levels). */
const MIN_STORES = 900;
/** Hornets raid a hive with at least this much honey (cell levels). */
const MIN_LOOT = 200;
/** So much snow in the entrance is worth a duty (0..1). */
const MIN_SNOW = 0.3;
/** The entrance of the hive takes more resin while it is not narrower than this. */
const NARROW_ENTRANCE = 0.85;

/** From this much rain on (0..1) nobody is sent out. */
const RAIN = 0.3;
/** The darkness (0..1) in which flowers can no longer be found, and in which no flight is asked for. */
const TOO_DARK_TO_GATHER = 0.6;
const TOO_DARK_TO_FLY = 0.8;

/** What is missing for work in the meadow: it has to be dry, bright and warm enough, with flowers that are open. */
export function gatheringObstacle({ sky, world }: Game): Obstacle | null {
  const { calendar, rain, night, temp } = sky;
  if (rain >= RAIN) return 'rain';
  if (night >= TOO_DARK_TO_GATHER) return 'dark';
  if (temp <= (calendar.season >= LATE ? MILD_WINTER_DAY : WARM_ENOUGH)) return 'cold';
  return world.open.includes(true) ? null : 'flowers';
}
export const outdoors = (game: Game) => gatheringObstacle(game) === null;

/** The same for work in the meadow by the light of a firefly: it has to be night, and not too cold for the firefly. */
export function nightObstacle({ sky, world }: Game): Obstacle | null {
  if (sky.rain >= RAIN) return 'rain';
  if (sky.night < TOO_DARK_TO_GATHER) return 'light';
  if (sky.temp <= MILD_WINTER_DAY) return 'cold';
  return world.open.includes(true) ? null : 'flowers';
}

/** The animals of the meadow sleep through the cold part of the year. */
const isAnimalSeason = ({ sky }: Game) => sky.calendar.season < LATE && sky.temp > WARM_ENOUGH;

/** It is dark and mild, and moths are about. */
const isMothNight = ({ sky }: Game) =>
  sky.night >= TOO_DARK_TO_GATHER && sky.rain < RAIN && sky.temp > MILD_WINTER_DAY && sky.calendar.season < LATE;

/** What is missing for a flight that needs no flowers: it can be made in winter and in the evening, but not in the rain. */
export function flightObstacle(
  { sky }: Game,
  warmEnough = MIN_FLIGHT_TEMPERATURE,
  tooDark = TOO_DARK_TO_FLY,
): Obstacle | null {
  if (sky.rain >= RAIN) return 'rain';
  if (sky.night >= tooDark) return 'dark';
  return sky.temp > warmEnough ? null : 'cold';
}

/** One bee alone finds its way by the light of the moon as well. */
export const flyable = (game: Game) => flightObstacle(game, MIN_FLIGHT_TEMPERATURE, Number.POSITIVE_INFINITY) === null;

/** The same for young bees, who leave the hive for the first time. */
export const fledglingObstacle = (game: Game) => flightObstacle(game, MIN_FLEDGLING_TEMPERATURE);

/** What is missing for work on the landing board, which is possible at night as well. */
export function boardObstacle({ sky }: Game): Obstacle | null {
  if (sky.rain >= RAIN) return 'rain';
  return sky.temp > MIN_FANNING_TEMPERATURE ? null : 'cold';
}

/** The first flight waits for nothing but heavy rain and hard frost: nobody has to begin the game shut in. */
const firstFlight = ({ sky }: Game): boolean => sky.rain < HEAVY_RAIN && sky.temp > MIN_FIRST_FLIGHT_TEMPERATURE;

/** Flower fields in bloom. */
export const openFields = (game: Game) =>
  FLOWER_FIELDS.filter((zone) => blooms(game.world, zone).length > MIN_FIELD_BLOOMS);

const isOnComb = ({ body }: Entity) =>
  body.tag === Surface.comb && (body.mode === Mode.walk || body.mode === Mode.dance);

/** Bees on the comb that dance, and forager bots, which could. */
export const dancers = (game: Game, entity: Entity) =>
  game.entities.filter(
    (other) =>
      other !== entity &&
      other.isBee &&
      other.isOnFeet &&
      isOnComb(other) &&
      (other.body.mode === Mode.dance || other.bot?.role === 'forager'),
  );

/** Whether there are enough bees in the hive to work with. */
function hasCompany(game: Game, entity: Entity): boolean {
  let count = 0;
  for (const other of game.entities)
    if (other !== entity && other.isBee && other.isOnFeet && other.inside > 0.5) count++;
  return count >= 3;
}

const hasNoPrey: Condition = (_game, entity) => entity.prey <= 0;

const isAnimalAbout =
  (name: string): Condition =>
  (game) =>
    outdoors(game) && isAnimalSeason(game) && game.wild.countAlive(TARGET_ANIMAL[name]!) > 0;

/** What has no place in the hive is carried a short way out, also at night. */
const canCarryOut = ({ sky }: Game) => sky.temp > MIN_CARRYING_TEMPERATURE && sky.rain < RAIN;
const canCarryTrash: Condition = (game, entity) =>
  canCarryOut(game) && game.colony.count[Cell.dirty]! >= 4 && entity.pollen < 0.05 && entity.resin <= RESIN_TRACE;

const hasBrood: Condition = ({ colony }) => colony.count[Cell.larva]! >= 40;

/** Duties that are not listed are always possible. */
const CONDITIONS: Record<string, Condition> = {
  // in the hive
  ask: (_game, entity) => entity.energy < 92,
  clean: ({ colony }) => colony.count[Cell.dirty]! >= 4,
  feed: hasBrood,
  hungry: hasBrood,
  queen: ({ colony }) => colony.succession.hasQueen && !colony.succession.isSwarming,
  honey: ({ colony }) => colony.count[Cell.nectar]! >= 30,
  build: ({ colony }) => colony.count[Cell.none]! >= 40,
  guard: ({ sky }) => sky.temp > MIN_WATCH_TEMPERATURE,
  warm: ({ sky }) => sky.temp < 12,
  groom: hasCompany,
  give: (game, entity) => hasCompany(game, entity) && (entity.nectar > 0.05 || game.colony.honey > MIN_STORES),
  trash: canCarryTrash,
  repair: ({ colony }) => colony.count[Cell.worn]! >= 4,
  royal: ({ colony }) => colony.succession.hasHeirs,
  breeze: (game) => boardObstacle(game) === null,
  // without foragers outside nobody comes home
  shift: outdoors,
  // it can come to a fight
  inspect: (game, entity) => outdoors(game) && !entity.rookie,
  beetle: canCarryOut,

  // in winter
  uncap: ({ colony, sky }) => isWinter(sky.calendar.season) && colony.honey > MIN_STORES,
  snow: ({ winter }) => winter.drift > MIN_SNOW,
  thaw: (game, entity) => isWinter(game.sky.calendar.season) && hasCompany(game, entity),
  airing: (game) => isWinter(game.sky.calendar.season) && flyable(game) && game.sky.temp > MIN_CARRYING_TEMPERATURE,

  follow: (game, entity) => outdoors(game) && dancers(game, entity).length > 0,
  dance: (game, entity) => outdoors(game) && !!entity.site && entity.site.q > MIN_SITE_YIELD,

  // outside
  exit: (game, entity) => entity.isHornet || firstFlight(game),
  sip: outdoors,
  nectar: outdoors,
  pollen: outdoors,
  water: outdoors,
  resin: (game) => outdoors(game) && game.colony.gate < NARROW_ENTRANCE,
  orient: firstFlight,
  patrol: flyable,
  visit: flyable,
  flowers: outdoors,
  taste: (game) => outdoors(game) && game.world.open.filter(Boolean).length >= SPECIES_TO_TASTE,
  race: flyable,
  skim: flyable,
  stray: flyable,
  young: (game) => fledglingObstacle(game) === null && !isWinter(game.sky.calendar.season) && hasRoomForGuests(game),
  // spiders weave until the winter comes
  cobweb: (game) => flyable(game) && areWebsUp(game.sky.calendar.season) && hasRoomForGuests(game),
  scout: outdoors,
  lights: (game) => nightObstacle(game) === null,
  field: (game) => outdoors(game) && openFields(game).length > 0,
  trip: (game, entity) => outdoors(game) && openFields(game).length > 0 && entity.resin <= RESIN_TRACE,
  dew: (game, entity) => outdoors(game) && game.sky.calendar.season < LATE && entity.nectar + entity.water < 0.45,

  // animals
  butterfly: (game) => outdoors(game) && isAnimalSeason(game),
  mothhunt: isMothNight,
  crab: isAnimalAbout('crab'),
  mantis: isAnimalAbout('mantis'),
  lizard: isAnimalAbout('lizard'),
  dragonfly: isAnimalAbout('dragonfly'),
  grub: isAnimalAbout('grub'),
  ant: (game) => outdoors(game) && isAnimalSeason(game) && game.wild.countAlive(Kind.ant) >= 2,
  moth: ({ wild }) => wild.countAlive(Kind.moth) > 0,
  dodge: (game) =>
    outdoors(game) &&
    isAnimalSeason(game) &&
    game.wild.countAlive(Kind.mantis) + game.wild.countAlive(Kind.lizard) + game.wild.countAlive(Kind.dragonfly) > 0,

  // hornets
  prey: hasNoPrey,
  bite: hasNoPrey,
  nestfood: (_game, entity) => entity.prey > 0,
  sap: (_game, entity) => entity.energy < 80 && entity.prey <= 0,
  loot: (game, entity) =>
    entity.prey <= 0 && game.colony.honey > MIN_LOOT && (!isWinter(game.sky.calendar.season) || flyable(game)),
};

export function possible(game: Game, entity: Entity, name: string): boolean {
  const condition = CONDITIONS[name];
  return condition ? condition(game, entity) : true;
}
