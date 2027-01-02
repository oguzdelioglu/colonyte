// Where the animals of the wild settle: on open flowers, stones, pines, on the ground, at the pond and on the comb.
import { Cell } from '../../shared/comb.ts';
import { Kind, MOVE } from '../../shared/constants.ts';
import { AREAS, blooms, dewSpots } from '../../shared/wild.ts';
import { type Flower, GARDEN, HIVE, Hit, POND, Surface, type World } from '../../shared/world.ts';
import type { Game } from '../game.ts';
import type { Wild } from '../wild.ts';
import { Zone } from '../zones.ts';
import type { Beast } from './beast.ts';

type Vector = [number, number, number];

export interface Place {
  position: Vector;
  normal: Vector;
  /** The flower it is on; -1 = none. */
  flower: number;
  /** It begins in the air. */
  isInAir?: boolean;
}

/** Random places tried before an animal gives up. */
const PLACE_TRIES = 8;
/** Flowers with the head turned further aside than this carry no animal (vertical part of the normal). */
const MIN_FLOWER_TILT = 0.35;
/** A mantis only sits on flowers higher than this (cm). */
const MANTIS_FLOWER_HEIGHT = 5;

const surface = new Hit();

/** Whether a player is within this distance. */
export function isPlayerNear(game: Game, x: number, y: number, z: number, radius: number): boolean {
  for (const client of game.clients)
    if (client.entity && client.entity.distanceSquaredTo({ x, y, z }) < radius * radius) return true;
  return false;
}

/** Whether an animal of this kind can sit on the flower. */
export const isSeatFor = (world: World, kind: number, flower: Flower) =>
  flower.ny > MIN_FLOWER_TILT &&
  (kind !== Kind.mantis || flower.y - world.height(flower.x, flower.z) > MANTIS_FLOWER_HEIGHT);

/** A free place for a new animal, out of sight of the players. */
export function findPlace(wild: Wild, kind: number, zone: number): Place | null {
  const { game } = wild;
  const { stand } = MOVE[kind]!;
  if (kind === Kind.crab || kind === Kind.mantis || (kind === Kind.grub && game.rng.chance(0.6)))
    return placeOnFlower(wild, kind, zone, stand);
  if (kind === Kind.dragonfly) return placeAtPond(game);
  if (kind === Kind.lizard) return placeOnStone(game, zone, stand);
  if (kind === Kind.ant) return zone === Zone.forest ? placeAtDew(game, stand) : placeOnHiveTrunk(game, stand);
  if (kind === Kind.moth) return placeOnComb(game, stand);
  if (kind === Kind.mouse) return placeBesideBoard(game, stand);
  return placeOnGround(game, zone, stand);
}

function placeOnFlower(wild: Wild, kind: number, zone: number, stand: number): Place | null {
  const { game } = wild;
  const seats = blooms(game.world, zone).filter((flower) => isSeatFor(game.world, kind, flower));
  if (!seats.length) return null;
  for (let k = 0; k < PLACE_TRIES; k++) {
    const { id, x, y, z, nx, ny, nz } = game.rng.pick(seats);
    if (isFlowerTaken(wild, id) || isPlayerNear(game, x, y, z, 70)) continue;
    return { position: [x + nx * stand, y + ny * stand, z + nz * stand], normal: [nx, ny, nz], flower: id };
  }
  return null;
}

/** Whether an animal sits on the flower. The seat of a moth is a cell of the comb, not a flower. */
export const isFlowerTaken = (wild: Wild, flower: number) =>
  wild.list.some((beast) => beast.seat === flower && beast.animal.kind !== Kind.moth);

/** Crab spiders have the colour of their flower: the network reuses the pollen species for it. */
export function takeFlowerColor(world: World, beast: Beast) {
  const flower = world.flowers[beast.seat];
  if (!flower) return;
  beast.animal.pollen = 1;
  beast.animal.pollenSp = flower.species;
}

function placeAtPond(game: Game): Place {
  const angle = game.rng.range(0, 6.28);
  return {
    position: [POND.x + Math.cos(angle) * 330, POND.level + 40, POND.z + Math.sin(angle) * 330],
    normal: [0, 1, 0],
    flower: -1,
    isInAir: true,
  };
}

/** Lizards bask on stones; without a stone in the zone they settle anywhere near its centre. */
function placeOnStone(game: Game, zone: number, stand: number): Place | null {
  const { world, rng } = game;
  const isInZone = (x: number, z: number) =>
    zone === Zone.garden ? Math.hypot(x - GARDEN.x, z - GARDEN.z) < 420 : world.zone(x, z) === zone;
  const stones = world.prims.filter(
    ({ tag, draw }) => tag === Surface.stone && draw?.type === 'stone' && draw.rx > 7 && isInZone(draw.cx, draw.cz),
  );
  const area = AREAS[zone]!;
  for (let k = 0; k < PLACE_TRIES; k++) {
    const stone = stones.length ? rng.pick(stones).draw : null;
    const x = stone ? stone.cx + rng.range(-2, 2) : area.x + rng.range(-120, 120);
    const z = stone ? stone.cz + rng.range(-2, 2) : area.z + rng.range(-120, 120);
    if (isPlayerNear(game, x, world.height(x, z), z, 90)) continue;
    return { position: dropToGround(world, x, z, stand, 14), normal: [0, 1, 0], flower: -1 };
  }
  return null;
}

function placeAtDew(game: Game, stand: number): Place | null {
  const { world, rng } = game;
  const dew = rng.pick(dewSpots(world));
  if (!dew || isPlayerNear(game, dew.x, dew.y, dew.z, 40)) return null;
  return pullToSurface(world, dew.x + rng.range(-5, 5), dew.y + rng.range(-9, 9), dew.z + rng.range(-5, 5), stand);
}

/** Raiding ants start on the trunk below the entrance of the hive. */
function placeOnHiveTrunk(game: Game, stand: number): Place {
  const { world, rng } = game;
  const [entranceX, entranceY] = world.gate(0);
  const angle = rng.range(-0.42, 0.42);
  return pullToSurface(
    world,
    entranceX + Math.sin(angle) * 66,
    entranceY - rng.range(22, 46),
    HIVE.z + Math.cos(angle) * 66,
    stand,
  );
}

/** A mouse climbs up beside the landing board. */
function placeBesideBoard({ world, rng }: Game, stand: number): Place {
  const [entranceX, entranceY] = world.gate(0);
  const angle = rng.chance(0.5) ? 0.5 : -0.5;
  const x = entranceX + Math.sin(angle) * 66;
  const z = HIVE.z + Math.cos(angle) * 66;
  return pullToSurface(world, x, entranceY - 26, z, stand);
}

function placeOnComb(game: Game, stand: number): Place | null {
  const { world, rng, colony } = game;
  const cell = colony.pick(rng.chance(0.5) ? Cell.pollen : Cell.honey, 40, () => rng.next());
  if (cell < 0) return null;
  const [x, y, z, outward] = world.cell(cell);
  return { position: [x! + outward! * stand, y!, z!], normal: [outward!, 0, 0], flower: -1 };
}

function placeOnGround(game: Game, zone: number, stand: number): Place | null {
  const { world, rng } = game;
  const area = AREAS[zone]!;
  const angle = rng.range(0, 6.28);
  const distance = Math.sqrt(rng.next()) * area.r * 0.7;
  const x = area.x + Math.cos(angle) * distance;
  const z = area.z + Math.sin(angle) * distance;
  if (isPlayerNear(game, x, world.height(x, z), z, 60)) return null;
  return { position: dropToGround(world, x, z, stand, 6), normal: [0, 1, 0], flower: -1 };
}

/** The world shows only what is near in height: a longer step could lead past it into the inside of a body, in cm. */
const LONGEST_DROP = 8;

/** The point above the ground or a stone where the animal stands; the search starts `lift` cm above the ground. */
export function dropToGround(world: World, x: number, z: number, stand: number, lift: number): Vector {
  let y = world.height(x, z) + lift + stand;
  for (let i = 0; i < 24; i++) {
    world.nearest(x, y, z, surface, Surface.flower);
    if (surface.d < stand + 0.05 || surface.ny < 0.2) break;
    y -= Math.min(LONGEST_DROP, Math.max(0.05, (surface.d - stand) * 0.9));
  }
  return [x, y, z];
}

/** Moves the point to the nearest surface, whatever its slope. */
function pullToSurface(world: World, x: number, y: number, z: number, stand: number): Place {
  const position: Vector = [x, y, z];
  for (let i = 0; i < 12; i++) {
    world.nearest(position[0], position[1], position[2], surface, Surface.flower);
    const gap = surface.d - stand;
    position[0] -= surface.nx * gap;
    position[1] -= surface.ny * gap;
    position[2] -= surface.nz * gap;
    if (Math.abs(gap) < 0.02) break;
  }
  return { position, normal: [surface.nx, surface.ny, surface.nz], flower: -1 };
}
