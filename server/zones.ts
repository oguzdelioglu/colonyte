/** Numbers of the zones that the rules of the server name. The order is that of ZONE_KEYS in shared/world.ts. */
export const Zone = {
  clover: 0,
  lavender: 1,
  poppy: 2,
  sunflower: 3,
  daisy: 4,
  garden: 5,
  pond: 6,
  forest: 7,
  hive: 8,
} as const;

/** The zones that are flower fields. */
export const FLOWER_FIELDS: readonly number[] = [Zone.clover, Zone.lavender, Zone.poppy, Zone.sunflower, Zone.daisy];
