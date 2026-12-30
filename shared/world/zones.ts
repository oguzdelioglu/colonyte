// The zones of the world. Tasks, animals and the names on the map refer to their numbers.
import { distanceTo, GARDEN, HIVE, POND } from './landmarks.ts';

/** Zones of the world, in the order of their numbers. The names shown to players are in the client's locales. */
export const ZONE_KEYS = [
  'clover',
  'lavender',
  'poppy',
  'sunflower',
  'daisy',
  'garden',
  'pond',
  'forest',
  'hive',
  'meadow',
] as const;

/** Numbers of the zones that the rules treat in their own way. */
export const Zone = { garden: 5, pond: 6, forest: 7, hive: 8, meadow: 9 } as const;

/** The flower fields: their index is the number of the zone. */
const FLOWER_FIELDS = [
  { x: 0, z: -230, r: 400 },
  { x: -780, z: 280, r: 380 },
  { x: 720, z: -160, r: 350 },
  { x: -240, z: 1250, r: 330 },
  { x: 330, z: 560, r: 300 },
] as const;
const HIVE_RADIUS = 110;
const GARDEN_RADIUS = 400;
const POND_RADIUS = 400;
/** The forest covers the north-east, beyond this line. */
const FOREST_LINE = 1700;

/** Number of the zone at a point. The meadow is everything between the others. */
export function zoneAt(x: number, z: number): number {
  if (distanceTo(HIVE, x, z) < HIVE_RADIUS) return Zone.hive;
  for (let i = 0; i < FLOWER_FIELDS.length; i++) {
    const field = FLOWER_FIELDS[i]!;
    if (distanceTo(field, x, z) < field.r) return i;
  }
  if (distanceTo(GARDEN, x, z) < GARDEN_RADIUS) return Zone.garden;
  if (distanceTo(POND, x, z) < POND_RADIUS) return Zone.pond;
  if (x - z > FOREST_LINE) return Zone.forest;
  return Zone.meadow;
}
