/** The honey league on the start screen: the ranking of the players. */
export const league = {
  title: 'Honey League',
  week: 'This week',
  all: 'All time',
  period: 'Period of the ranking',
  podium: 'The best three',
  nextWeekDays: 'New race in {d} d {h} h',
  nextWeekHours: 'New race in {h} h {m} min',
  players: {
    one: '{n} player in the ranking',
    other: '{n} players in the ranking',
  },
  free: 'Free',
  points: '{n} points',
  place: 'Place {place}',
  you: 'You',
  online: 'In the game now',
  life: 'Life {n}',
  empty: 'The throne is empty',
  emptyNote: 'The first bee with {n} points takes it.',
  yourPlace: 'You are in place {place}',
  notYet: 'You are not in the ranking yet',
  pass: '{n} more points to pass {name}',
  enter: '{n} more points and your name is here',
  lead: 'You lead! {name} is {n} points behind',
  alone: 'You lead! Now defend your place',
  wayCurrent: 'Finish your current task and you are ahead',
  wayRisky: 'One risky task is enough',
  wayDeadly: 'One deadly task is enough',
  wayTasks: {
    one: 'About {n} more task',
    other: 'About {n} more tasks',
  },
  visit: '+{n} this visit',
  visitPlaces: {
    one: '{n} place up',
    other: '{n} places up',
  },
  nextTitle: '{n} points to {title}',
  lastTitle: 'The highest title of all',
  close: 'Close',
  invite: 'Can you make it to the top?',
  inviteNote: 'Every task earns points. {n} are enough to enter.',
  /** Heading of a tier: its first and last place. */
  range: '{from}–{to}',
  toTier: {
    one: '{n} place to {tier}',
    other: '{n} places to {tier}',
  },
  freePlaces: {
    one: 'Place {from} of the top 100 is still free',
    other: 'Places {from} to 100 are still free',
  },
  showAll: 'Show all {n} places',
  report: 'Report this name',
  reportSure: 'Press again to report it',
  scroll: '{scroll} shows more places',
};

/** Tiers of the ranking, from the first place down to the hundredth. */
export const tiers = {
  throne: 'The throne',
  crown: 'Crown bearers',
  royal: 'Royal circle',
  gold: 'Golden comb',
  silver: 'Silver comb',
  bronze: 'Bronze comb',
};

/** From the first points to the greatest honour. */
export const titles = {
  list: [
    'Egg',
    'Larva',
    'Pupa',
    'Worker',
    'Scout',
    'Guard',
    'Royal guard',
    'Legend',
    'Living legend',
    'Ancestor',
    'Immortal',
  ],
};

/** What a player in the ranking has done. The number stands above the word. */
export const deeds = {
  duty: 'tasks',
  flowers: 'flowers',
  feed: 'feedings',
  build: 'cells built',
  hunt: 'hunts',
  rescue: 'rescues',
  dance: 'dances',
  nestfood: 'prey for the nest',
};
