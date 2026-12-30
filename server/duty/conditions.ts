// Whether a duty can be done right now. Nobody is sent to the flowers at night or to larvae in winter.
import { Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { Kind } from '../../shared/constants.ts';
import { blooms } from '../../shared/wild.ts';
import { Surf } from '../../shared/world.ts';
import { type Ent, MIN_SITE_YIELD } from '../ent.ts';
import type { Game } from '../game.ts';
import { FLOWER_FIELDS } from '../zones.ts';
import { TARGET_ANIMAL } from './catalog.ts';

type Condition = (game: Game, ent: Ent) => boolean;

/** A field is worth a duty when it has more open flowers than this. */
const MIN_FIELD_BLOOMS = 25;

/** Fit for flying: not winter, dry, bright and warm enough. */
export function outdoors(game: Game): boolean {
  const { cal, rain, night, temp } = game.sky;
  return cal.season < 2.9 && rain < 0.3 && night < 0.6 && temp > 10;
}

/** Flower fields in bloom. */
export const openFields = (game: Game) =>
  FLOWER_FIELDS.filter((zone) => blooms(game.world, zone).length > MIN_FIELD_BLOOMS);

const isOnComb = ({ body }: Ent) => body.tag === Surf.comb && (body.mode === Mode.walk || body.mode === Mode.dance);

/** Bees on the comb that dance, and forager bots, which could. */
export const dancers = (game: Game, ent: Ent) =>
  game.ents.filter(
    (other) =>
      other !== ent &&
      other.isBee &&
      other.up &&
      isOnComb(other) &&
      (other.body.mode === Mode.dance || other.bot?.role === 'forager'),
  );

/** Whether there are enough bees in the hive to work with. */
function hasCompany(game: Game, ent: Ent): boolean {
  let count = 0;
  for (const other of game.ents) if (other !== ent && other.isBee && other.up && other.inside > 0.5) count++;
  return count >= 3;
}

const hasNoPrey: Condition = (_game, ent) => ent.prey <= 0;

const isAnimalAbout =
  (name: string): Condition =>
  (game) =>
    outdoors(game) && game.wild.alive(TARGET_ANIMAL[name]!) > 0;

function canCarryTrash({ colony, sky }: Game, ent: Ent): boolean {
  return (
    colony.count[Cell.dirty]! >= 4 &&
    sky.temp > 11 &&
    sky.rain < 0.3 &&
    sky.cal.season < 2.9 &&
    ent.pollen < 0.05 &&
    ent.resin <= 0
  );
}

/** Duties that are not listed are always possible. */
const CONDITIONS: Record<string, Condition> = {
  // in the hive
  ask: (_game, ent) => ent.energy < 92,
  clean: ({ colony }) => colony.count[Cell.dirty]! >= 4,
  feed: ({ colony }) => colony.count[Cell.larva]! >= 40,
  queen: ({ colony }) => colony.queenless <= 0,
  honey: ({ colony }) => colony.count[Cell.nectar]! >= 30,
  build: ({ colony }) => colony.count[Cell.none]! >= 40,
  guard: ({ sky }) => sky.temp > 9 && sky.cal.season < 2.95,
  warm: ({ sky }) => sky.temp < 12,
  groom: hasCompany,
  give: (game, ent) => hasCompany(game, ent) && (ent.nectar > 0.05 || outdoors(game)),
  trash: canCarryTrash,
  follow: (game, ent) => outdoors(game) && dancers(game, ent).length > 0,
  dance: (game, ent) => outdoors(game) && !!ent.site && ent.site.q > MIN_SITE_YIELD,

  // outside
  exit: (game, ent) => ent.isHornet || outdoors(game),
  sip: outdoors,
  nectar: outdoors,
  pollen: outdoors,
  water: outdoors,
  resin: outdoors,
  orient: outdoors,
  patrol: outdoors,
  visit: outdoors,
  flowers: outdoors,
  taste: outdoors,
  race: outdoors,
  field: (game) => outdoors(game) && openFields(game).length > 0,
  trip: (game, ent) => outdoors(game) && openFields(game).length > 0 && ent.resin <= 0,
  dew: (game, ent) => outdoors(game) && ent.nectar + ent.water < 0.45,

  // animals
  crab: isAnimalAbout('crab'),
  mantis: isAnimalAbout('mantis'),
  lizard: isAnimalAbout('lizard'),
  dragonfly: isAnimalAbout('dragonfly'),
  grub: isAnimalAbout('grub'),
  ant: (game) => outdoors(game) && game.wild.alive(Kind.ant) >= 2,
  moth: ({ wild }) => wild.alive(Kind.moth) > 0,
  dodge: (game) =>
    outdoors(game) && game.wild.alive(Kind.mantis) + game.wild.alive(Kind.lizard) + game.wild.alive(Kind.dragonfly) > 0,

  // hornets
  prey: hasNoPrey,
  bite: hasNoPrey,
  nestfood: (_game, ent) => ent.prey > 0,
  sap: (_game, ent) => ent.energy < 80 && ent.prey <= 0,
  loot: ({ colony, sky }, ent) => ent.prey <= 0 && colony.honey > 200 && sky.cal.season < 2.9,
};

export function possible(game: Game, ent: Ent, name: string): boolean {
  const condition = CONDITIONS[name];
  return condition ? condition(game, ent) : true;
}
