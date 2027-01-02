// Where a task begins, and the flower to which it leads.
import { Mode } from '../../shared/actions.ts';
import { GROUNDS } from '../../shared/wild.ts';
import { FLOWERS, type Flower, Hit, Surface } from '../../shared/world.ts';
import { YOUNG_BEE_DAYS } from '../duty/choice.ts';
import { atDoor } from '../duty/places.ts';
import type { Entity } from '../entity.ts';
import { isNearWeb } from '../game/open-air.ts';
import type { Game } from '../game.ts';
import { isFlowerTaken } from '../wild/placement.ts';

const TRIES = 40;
/** So much room there is above a flower on which the player has to land: so high above its head, and around that, in cm. */
const ROOM_ABOVE = { height: 12, radius: 6 } as const;

const surface = new Hit();

/** Where somebody begins a flight: at the door, as long as it is still inside. */
export function startOf(game: Game, entity: Entity): readonly [x: number, y: number, z: number] {
  const { body, inside } = entity;
  return inside > 0.5 ? atDoor(game, entity, 0) : [body.x, body.y, body.z];
}

/** Young bees are not led where it is dangerous. */
export const isHarmless = ({ world }: Game, { isBee, age }: Entity, { x, z }: { x: number; z: number }) =>
  !isBee || age >= YOUNG_BEE_DAYS || GROUNDS[world.zone(x, z)]?.risk === 1;

/** Whether the flower gives nectar, no animal sits on it, and nothing is in the way above it. */
export const canLandOn = ({ world, wild }: Game, { id, species, x, y, z }: Flower) =>
  FLOWERS[species]!.nectar > 0 &&
  !isNearWeb(world, x, z) &&
  !isFlowerTaken(wild, id) &&
  world.nearest(x, y + ROOM_ABOVE.height, z, surface).d > ROOM_ABOVE.radius;

export const isOnFlower = ({ body }: Entity, { id }: Flower) =>
  body.mode === Mode.walk && body.tag === Surface.flower && body.ref === id;

/**
 * An open flower that is between so many cm away. When there are none, as in the forest and in late autumn, one of the
 * nearest ones behind that.
 */
export function findFlower(
  game: Game,
  worker: Entity,
  [from, to]: readonly [number, number],
  isSuitable: (flower: Flower) => boolean,
): Flower | null {
  const { world, rng } = game;
  const [x, , z] = startOf(game, worker);
  const open = world.flowers
    .filter(({ species }) => world.open[species])
    .map((flower) => ({ flower, distance: Math.hypot(flower.x - x, flower.z - z) }))
    .filter(({ distance }) => distance > from);
  const near = open.filter(({ distance }) => distance < to);
  let suitable: Flower | null = null;
  for (let tries = 0; tries < TRIES && near.length; tries++) {
    const { flower } = rng.pick(near);
    if (!isSuitable(flower)) continue;
    if (isHarmless(game, worker, flower)) return flower;
    suitable ??= flower;
  }
  if (suitable) return suitable;
  const far = open.filter(({ distance }) => distance >= to).sort((a, b) => a.distance - b.distance);
  return far.find(({ flower }) => isSuitable(flower))?.flower ?? null;
}
