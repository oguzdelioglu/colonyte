/** Seasons. */
export const seasons = {
  spring: 'Spring',
  summer: 'Summer',
  autumn: 'Autumn',
  winter: 'Winter',
};

/** Zones of the world. Keys follow `ZONE_KEYS` in shared/world.ts. */
export const places = {
  clover: 'Clover flats',
  lavender: 'Lavender field',
  poppy: 'Poppy slope',
  sunflower: 'Sunflowers',
  daisy: 'Daisy patch',
  garden: 'Human garden',
  pond: 'Pond',
  forest: 'Forest edge',
  hive: 'Hive tree',
  meadow: 'Meadow',
};

/** Flower species. Keys follow `FLOWERS` in shared/world.ts. */
export const flowers = {
  clover: 'Clover',
  daisy: 'Daisy',
  lavender: 'Lavender',
  poppy: 'Poppy',
  sunflower: 'Sunflower',
  dandelion: 'Dandelion',
  crocus: 'Crocus',
  geranium: 'Geranium',
  ivy: 'Ivy',
};

/** The three combs in the hive, as seen by whoever comes in. */
export const combs = {
  /** The side of the comb that the player walks on is not the one with the target. */
  behind: 'On the other side',
  left: 'Left comb',
  middle: 'Middle comb',
  right: 'Right comb',
  /** {comb} is one of the three above. */
  farSide: '{comb}, far side',
};

/** Compass directions, clockwise from north. */
export const compass = {
  directions: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
};
