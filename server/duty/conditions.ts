// Whether a duty can be done right now. Nobody is sent to the flowers at night or to larvae in winter.
import { Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Kind } from '../../shared/constants.ts';
import { blooms } from '../../shared/wild.ts';
import { Surface } from '../../shared/world.ts';
import { RESIN_TRACE } from '../acts/hints.ts';
import { type Entity, MIN_SITE_YIELD } from '../entity.ts';
import type { Game } from '../game.ts';
import { FLOWER_FIELDS } from '../zones.ts';
import { SPECIES_TO_TASTE, TARGET_ANIMAL } from './catalog.ts';

/** Below this temperature outside no flight is asked for, in °C. */
const MIN_FLIGHT_TEMPERATURE = -2;
/** The first flight is asked for down to this temperature, which only a winter night with rain falls below, °C. */
const MIN_FIRST_FLIGHT_TEMPERATURE = -5;
/** From this much rain on (0..1) not even the first flight is asked for. */
const HEAVY_RAIN = 0.5;

type Condition = (game: Game, entity: Entity) => boolean;

/** A field is worth a duty when it has more open flowers than this. */
const MIN_FIELD_BLOOMS = 25;
/** The entrance of the hive takes more resin while it is not narrower than this. */
const NARROW_ENTRANCE = 0.85;

/** Fit for flying: not winter, dry, bright and warm enough. */
export function outdoors(game: Game): boolean {
  const { calendar, rain, night, temp } = game.sky;
  return calendar.season < 2.9 && rain < 0.3 && night < 0.6 && temp > 10;
}

/** Good enough for a flight that needs no flowers: also in winter and in the evening, but not in the rain. */
export function flyable({ sky }: Game): boolean {
  return sky.rain < 0.3 && sky.night < 0.8 && sky.temp > MIN_FLIGHT_TEMPERATURE;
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
    outdoors(game) && game.wild.countAlive(TARGET_ANIMAL[name]!) > 0;

function canCarryTrash({ colony, sky }: Game, entity: Entity): boolean {
  return (
    colony.count[Cell.dirty]! >= 4 &&
    sky.temp > 11 &&
    sky.rain < 0.3 &&
    sky.calendar.season < 2.9 &&
    entity.pollen < 0.05 &&
    entity.resin <= RESIN_TRACE
  );
}

/** Duties that are not listed are always possible. */
const CONDITIONS: Record<string, Condition> = {
  // in the hive
  ask: (_game, entity) => entity.energy < 92,
  clean: ({ colony }) => colony.count[Cell.dirty]! >= 4,
  feed: ({ colony }) => colony.count[Cell.larva]! >= 40,
  queen: ({ colony }) => colony.queenless <= 0,
  honey: ({ colony }) => colony.count[Cell.nectar]! >= 30,
  build: ({ colony }) => colony.count[Cell.none]! >= 40,
  guard: ({ sky }) => sky.temp > 9 && sky.calendar.season < 2.95,
  warm: ({ sky }) => sky.temp < 12,
  groom: hasCompany,
  give: (game, entity) => hasCompany(game, entity) && (entity.nectar > 0.05 || outdoors(game)),
  trash: canCarryTrash,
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
  field: (game) => outdoors(game) && openFields(game).length > 0,
  trip: (game, entity) => outdoors(game) && openFields(game).length > 0 && entity.resin <= RESIN_TRACE,
  dew: (game, entity) => outdoors(game) && entity.nectar + entity.water < 0.45,

  // animals
  crab: isAnimalAbout('crab'),
  mantis: isAnimalAbout('mantis'),
  lizard: isAnimalAbout('lizard'),
  dragonfly: isAnimalAbout('dragonfly'),
  grub: isAnimalAbout('grub'),
  ant: (game) => outdoors(game) && game.wild.countAlive(Kind.ant) >= 2,
  moth: ({ wild }) => wild.countAlive(Kind.moth) > 0,
  dodge: (game) =>
    outdoors(game) &&
    game.wild.countAlive(Kind.mantis) + game.wild.countAlive(Kind.lizard) + game.wild.countAlive(Kind.dragonfly) > 0,

  // hornets
  prey: hasNoPrey,
  bite: hasNoPrey,
  nestfood: (_game, entity) => entity.prey > 0,
  sap: (_game, entity) => entity.energy < 80 && entity.prey <= 0,
  loot: ({ colony, sky }, entity) => entity.prey <= 0 && colony.honey > 200 && sky.calendar.season < 2.9,
};

export function possible(game: Game, entity: Entity, name: string): boolean {
  const condition = CONDITIONS[name];
  return condition ? condition(game, entity) : true;
}
