/** What happens in the middle of a task for two, and how a contest has ended. {name} is the other player. */
export const joint = {
  // ---- contests ----
  against: 'Against {name}',
  go: 'Go!',
  halt: 'It begins as soon as both of you are at the start',
  caughtYou: 'Caught! Now you are it',
  caughtOther: 'Now {name} is it. Get away!',
  // {n} is what the player has reached, {rival} what the other one has
  won: 'You have won',
  lost: '{name} has won',
  draw: 'A draw',
  rings: '{n} : {rival} rings',
  grains: '{n} : {rival} grains of pollen',
  seconds: '{n} : {rival} seconds not caught',
  tally: 'Between you two {n} : {rival}',

  // ---- tasks ----
  slippedYou: 'The load has slipped from you',
  slippedOther: 'The load has slipped from {name}. Hold on',
  lightYou: 'Now you carry the light, and {name} gathers',
  lightOther: 'Now you gather, and {name} carries the light',
  strayed: 'One of the young bees has strayed',
  fetched: 'The young bees are all together again',

  // ---- chapters of adventures ----
  sisterStrayed: 'She has fallen back',
  sisterFetched: 'She is with you again',
  found: 'Trace {n} of {total} found',
  woken: 'One of the sisters is awake again',
};
