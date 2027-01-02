// Codes of movement modes and actions as they travel over the network. The client derives the animations from them.
export const Mode = {
  fly: 0,
  walk: 1,
  held: 2,
  down: 3,
  dead: 4,
  cell: 5,
  cling: 6,
  /** The velocity fields carry the dance: vx is the angle, vy the elapsed time (s), vz the length of the run (s). */
  dance: 7,
  /** Wrestling with a bee of another colony: both bodies are moved by the fight. */
  grapple: 8,
} as const;
export type Mode = (typeof Mode)[keyof typeof Mode];

export const Act = {
  none: 0,
  drink: 1,
  pollen: 2,
  pack: 3,
  groom: 4,
  sting: 5,
  bite: 6,
  waggle: 7,
  fan: 8,
  shiver: 9,
  feed: 10,
  build: 11,
  clean: 12,
  emerge: 13,
  guard: 14,
  struggle: 15,
  carry: 16,
  sleep: 17,
  nurse: 18,
  danceTurn: 19,
  sniff: 20,
  hawk: 21,
  lay: 22,
} as const;
export type Act = (typeof Act)[keyof typeof Act];
/** Name of each action, by its number. */
export const ACT_NAMES = Object.keys(Act) as (keyof typeof Act)[];

/** What the use key (E) does in the current situation. The server chooses it, the client shows its text. */
export const Hint = {
  none: 0,
  land: 1,
  nectar: 2,
  pollen: 3,
  water: 4,
  resin: 5,
  eat: 6,
  storeNectar: 7,
  storePollen: 8,
  clean: 9,
  feedLarva: 10,
  build: 11,
  ripen: 12,
  give: 13,
  ask: 14,
  rescue: 15,
  /** Mending a worn cell. */
  repair: 16,
  propolis: 17,
  dance: 18,
  feedQueen: 19,
  groom: 20,
  prey: 21,
  feedNest: 22,
  secretion: 23,
  cool: 24,
  eatPollen: 25,
  /** Royal jelly for a young queen in her cell. */
  royal: 26,
  emerge: 27,
  drinkSap: 28,
  /** Licking dew and resting: possible on every surface when the energy runs out. */
  rest: 29,
  /** Honeydew on a pine. */
  dew: 30,
  /** Picking up litter. */
  take: 31,
  /** Hornet: stealing honey from the comb. */
  loot: 32,
  /** Winter: opening a sealed cell for the bees that heat. */
  uncap: 33,
  /** Winter: clearing the snow out of the entrance. */
  snow: 34,
  /** Winter: warming a numb bee. */
  thaw: 35,
  /** Filling the crop from a cell, to pass the honey on. */
  draw: 36,
  /** Warming a friend who is too cold to fly. */
  warm: 37,
  /** One beat of the duet that two bees fan at the entrance. */
  fan: 38,
  /** Taking over the nectar of a forager who has come home. */
  unload: 39,
  /** Telling by its smell whether a visitor belongs to the hive. */
  sniff: 40,
  /** Catching what runs away on the comb: one press at the right moment. */
  grab: 41,
  /** In the air, right beside a thread of a web: one press cuts it. */
  cut: 42,
} as const;
export type Hint = (typeof Hint)[keyof typeof Hint];
/** Name of each hint, by its number. */
export const HINT_NAMES = Object.keys(Hint) as (keyof typeof Hint)[];

/** What continuous work fills: the crop and the baskets, or the bee itself when it eats and rests. */
export type Load = 'nectar' | 'pollen' | 'water' | 'resin' | 'jelly' | 'energy' | 'rest';
/** Why that is finished: the flower has no more, the bee has no more room, or the colony has got all of it. */
export type LoadEnd = 'empty' | 'full' | 'stored';
