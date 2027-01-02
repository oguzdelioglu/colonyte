// Where a duty takes place: the next ring of a flight, a zone to explore, an animal or a bee.
import { Kind } from '../../shared/constants.ts';
import { ringAt } from '../../shared/rings.ts';
import { isSceneTask } from '../../shared/scenes.ts';
import { AREAS, dewSpots } from '../../shared/wild.ts';
import { LANDING_BOARD } from '../../shared/world/landmarks.ts';
import { HIVE, NEST, POND } from '../../shared/world.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { Zone } from '../zones.ts';
import { TARGET_ANIMAL } from './catalog.ts';
import { type At, type Duty, stepsDone } from './types.ts';

interface Landmark {
  x: number;
  z: number;
  /** height above the ground */
  height: number;
  radius: number;
}

/** Where to fly to explore a zone. The garden, the pond and the hive have rules of their own. */
const LANDMARKS: Record<number, Landmark> = {
  [Zone.clover]: { x: 0, z: -230, height: 16, radius: 44 },
  [Zone.lavender]: { x: -780, z: 280, height: 40, radius: 52 },
  [Zone.poppy]: { x: 720, z: -160, height: 40, radius: 50 },
  [Zone.sunflower]: { x: -240, z: 1250, height: 120, radius: 60 },
  [Zone.daisy]: { x: 330, z: 560, height: 24, radius: 46 },
  [Zone.forest]: { x: 900, z: -900, height: 30, radius: 56 },
};

/** Radius of the target around an animal. */
const ANIMAL_RADIUS: Record<string, number> = { moth: 5, ant: 16, dragonfly: 40 };
const DEFAULT_ANIMAL_RADIUS = 26;
const DODGE_RADIUS = 34;
/** How far from the hive the bees fly to relieve themselves, and the radius of that place, in cm. */
const AIRING_DISTANCE = 190;
const AIRING_RADIUS = 46;
/** Radius around a numb bee on the comb. */
const NUMB_RADIUS = 3;
/** The middle of the landing board in front of the entrance, in cm. */
const ON_BOARD = 4;
/** Waste is carried to a place so far in front of the entrance, and drops at this distance from the hive, in cm. */
const WASTE = { place: 95, radius: 40, distance: 118 } as const;

export function placeOfZone({ world }: Game, zone: number): At {
  switch (zone) {
    case Zone.garden: {
      const [x, y, z] = world.birdbath;
      return [x, y + 6, z, 42];
    }
    case Zone.pond:
      return [POND.x, POND.level + 12, POND.z, 70];
    case Zone.hive:
      return [...world.gate(70), 42];
    default: {
      const { x, z, height, radius } = LANDMARKS[zone]!;
      return [x, world.height(x, z) + height, z, radius];
    }
  }
}

/** In front of the entrance of somebody's home, at this distance from it. */
export function atDoor({ world }: Game, { isHornet }: Entity, ahead: number): [x: number, y: number, z: number] {
  if (!isHornet) return world.gate(ahead);
  const along = NEST.half + ahead;
  return [NEST.x + NEST.ax * along, world.nestY + NEST.ay * along, NEST.z + NEST.az * along];
}

/** Where a bee stands that works at the entrance. */
export function boardPlace({ world }: Game): At {
  const [x, y, z] = world.gate(ON_BOARD);
  return [x, y + LANDING_BOARD.y, z, LANDING_BOARD.r];
}

/** Where a bee carries whatever has no place in the hive. */
export const wastePlace = ({ world }: Game): At => [...world.gate(WASTE.place), WASTE.radius];
/** Outside, and so far away that waste may drop. */
export const isAwayFromHive = ({ body, inside }: Entity) =>
  inside < 0.1 && Math.hypot(body.x - HIVE.x, body.z - HIVE.z) > WASTE.distance;

const around = ({ body }: Entity, radius: number): At => [body.x, body.y, body.z, radius];

function nearestAnimal({ wild }: Game, kind: number | number[], entity: Entity, radius: number): At | undefined {
  const animal = wild.nearest(kind, entity);
  return animal ? around(animal, radius) : undefined;
}

function nearestNumb({ winter }: Game, entity: Entity): At | undefined {
  const [nearest] = winter.numb().sort((a, b) => a.distanceSquaredTo(entity.body) - b.distanceSquaredTo(entity.body));
  return nearest && around(nearest, NUMB_RADIUS);
}

function nearestDew({ world }: Game, entity: Entity): At {
  const spots = dewSpots(world);
  const { x, y, z } = spots.reduce(
    (best, spot) => (entity.distanceSquaredTo(spot) < entity.distanceSquaredTo(best) ? spot : best),
    spots[0]!,
  );
  return [x, y, z, 9];
}

function fieldPlace({ world }: Game, zone: number): At {
  const { x, z, r } = AREAS[zone]!;
  return [x, world.height(x, z) + 20, z, r * 0.62];
}

/** Brings the place of a duty up to date. Work without a fixed place keeps what it has, and so does a task for two. */
export function aim(game: Game, duty: Duty, entity: Entity) {
  const { world, byId } = game;
  if (duty.mate !== undefined) return;
  if (isSceneTask(duty.k)) {
    game.scenes.describe(entity, duty);
    return;
  }
  switch (duty.k) {
    case 'race':
    case 'orient':
    case 'patrol':
    case 'skim':
      duty.at = ringAt(world, duty.k, stepsDone(duty), duty.course);
      return;
    case 'visit':
      duty.at = placeOfZone(game, duty.zone ?? 0);
      return;
    case 'field':
      duty.at = fieldPlace(game, duty.zone!);
      return;
    case 'trip':
      // the way out, then the way home
      duty.at = duty.n >= 2 ? [...world.gate(30), 26] : placeOfZone(game, duty.zone!);
      return;
    case 'airing':
      // out into the open, then home
      duty.at = duty.n >= 1 ? [...world.gate(30), 26] : [...world.gate(AIRING_DISTANCE), AIRING_RADIUS];
      return;
    case 'thaw':
      duty.at = nearestNumb(game, entity);
      return;
    case 'dew':
      duty.at = nearestDew(game, entity);
      return;
    case 'trash':
      duty.at = entity.cargo > 0 ? wastePlace(game) : undefined;
      return;
    case 'dodge':
      duty.at = nearestAnimal(game, [Kind.mantis, Kind.lizard, Kind.dragonfly], entity, DODGE_RADIUS);
      return;
  }
  const animal = TARGET_ANIMAL[duty.k];
  if (animal !== undefined) {
    duty.at = nearestAnimal(game, animal, entity, ANIMAL_RADIUS[duty.k] ?? DEFAULT_ANIMAL_RADIUS);
    return;
  }
  if (duty.who === undefined) return;
  const target = byId.get(duty.who);
  if (target) duty.at = around(target, duty.k === 'rescue' ? 9 : 26);
}
