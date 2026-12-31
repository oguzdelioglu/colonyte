// When everything happens in the trailer (seconds). Music and picture share these times: one beat lasts half a second,
// one bar two seconds.

export const BEAT = 0.5;
export const BAR = 4 * BEAT;
export const DURATION = 42;

/** Beginning of each scene. */
export const SCENES = {
  face: 0,
  hatch: 4,
  nurse: 6,
  builder: 7,
  guard: 8,
  takeoff: 9,
  reveal: 10,
  play: 14,
  seasons: 16,
  dance: 18,
  players: 20,
  mantis: 24,
  frog: 25,
  dragonfly: 26,
  web: 27,
  siege: 28,
  ball: 30,
  hornet: 32,
  start: 34,
  end: 36,
} as const;

/** The camera falls into the eye of the bee. */
export const DIVE_AT = 3;
/** The creatures strike one beat after the cut. */
export const STRIKE_AFTER = BEAT;
/** The names of the players appear one after the other. */
export const NAME_TAGS = { first: 20.25, every: 0.125, count: 11 } as const;
/** The number of players counts up. */
export const COUNT_AT = 22;
/** The letters of the name on the start screen, and the click on the button. */
export const TYPING = { first: SCENES.start + 0.38, every: 0.13, letters: 4 } as const;
export const CLICK_AT = SCENES.start + 1.5;
/** The bee lands on the sunflower. */
export const LANDING_AT = SCENES.play + 1.32;
