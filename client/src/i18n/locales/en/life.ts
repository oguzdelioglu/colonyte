/** Abilities a bee can learn or inherit. */
export const abilities = {
  armor: 'Hard shell',
  armorNote: 'Take 15% less damage',
  quick: 'Nimble',
  quickNote: 'Dash recharges a third faster',
  thrift: 'Thrifty',
  thriftNote: 'Energy drains 15% slower',
  scout: 'Keen eye',
  scoutNote: 'Spot hidden animals from afar',
  healer: 'Healer',
  healerNote: 'Revive twice as fast and heal faster in the hive',
  swift: 'Tailwind',
  swiftNote: 'Fly 6% faster',
  wings: 'Strong wings',
  wingsNote: 'Wings wear 25% slower',
  sting: 'Sharp sting',
  stingNote: '30% more damage',
  crop: 'Large crop',
  cropNote: '20% more nectar',
  warm: 'Winter coat',
  warmNote: 'Resists cold and rain, warms friends twice as fast',
  wise: 'Fast learner',
  wiseNote: 'Skills grow 15% faster',
};

/** Pairs of abilities with an extra effect. */
export const synergies = {
  gale: 'Gale wings',
  galeNote: 'Sprinting uses 25% less energy',
  hearth: 'Warm heart',
  hearthNote: 'You heal faster outside the hive too',
  flurry: 'Lightning sting',
  flurryNote: 'Half as long again to strike back after a dodge',
  harvest: 'Harvester',
  harvestNote: 'Gather nectar and pollen 20% faster',
  insight: 'Old wisdom',
  insightNote: 'Skills grow another 10% faster',
  bulwark: 'Armoured coat',
  bulwarkNote: 'Venom wears off twice as fast',
};

/** Jobs of a worker bee. */
export const jobs = {
  cleaner: 'Cleaner',
  nurse: 'Nurse',
  builder: 'Builder',
  guard: 'Guard',
  forager: 'Forager',
};
/** What a hornet calls the same work. */
export const hornetJobs = {
  guard: 'Hunter',
  forager: 'Scout',
};

/** How a life ended. */
export const causes = {
  hornet: 'Fell to a hornet',
  sting: 'Killed by bee stings',
  robber: 'Killed by robber bees',
  ball: 'Cooked inside a heat ball',
  spider: 'Bitten by a web spider',
  frog: 'Caught by a frog',
  bird: 'Caught by a bee-eater',
  poison: 'Poisoned by garden spray',
  hunger: 'Starved',
  cold: 'Froze in the cold',
  heat: 'Overheated',
  crab: 'Ambushed by a crab spider',
  mantis: 'Caught by a mantis',
  lizard: 'Eaten by a lizard',
  dragonfly: 'Fell to a dragonfly',
  ant: 'Overrun by ants',
  mouse: 'Bitten by a mouse',
  age: 'Died of old age, work done',
  /** One that only a newer server knows. */
  unknown: 'Reached the end of its life',
};

/** Comparison of a life with the best results of all lives before. */
export const records = {
  age: {
    one: '{n} day',
    other: '{n} days',
  },
  duty: {
    one: '{n} task',
    other: '{n} tasks',
  },
  flowers: {
    one: '{n} flower',
    other: '{n} flowers',
  },
  feed: {
    one: '{n} larva',
    other: '{n} larvae',
  },
  prey: {
    one: '{n} catch',
    other: '{n} catches',
  },
  hunt: {
    one: '{n} hunter',
    other: '{n} hunters',
  },
  first: 'First record: {result}',
  broken: 'New record: {result}',
  before: '(before: {best})',
  equal: 'Record matched: {result}',
  missed: '{difference} short of your record',
  best: '(record: {best})',
};

/** The card shown when a life ends. */
export const lifeCard = {
  title: 'Life Card',
  diedAway: 'Your bee died while you were away.',
  hornetDiedAway: 'Your hornet died while you were away.',
  shareText: {
    one: '{name} lived {n} day. Be a bee too:',
    other: '{name} lived {n} days. Be a bee too:',
  },
  life: 'Life {n}',
  generation: 'Generation {n}',
  fullLife: 'Lived a full life',
  livedDays: {
    one: 'Lived {n} day',
    other: 'Lived {n} days',
  },
  saveImage: 'Save image',
  bornAgain: 'Be born again',
  asHornet: 'As a hornet',
  inherit: 'What will you pass on?',
  inheritAbility: 'Half of your skill and one ability from this life carry over.',
  inheritTrait: 'Half of your skill and one trait carry over.',
  flowers: 'flowers',
  nectar: 'nectar',
  pollen: 'pollen',
  larvaeFed: 'larvae fed',
  cellsCleaned: 'cells cleaned',
  cellsBuilt: 'cells built',
  honeyRipened: 'honey ripened',
  dances: 'dances',
  rescues: 'bees saved',
  heatBalls: 'heat balls',
  prey: 'prey',
  huntersBeaten: 'hunters beaten',
  flown: 'flown',
};
