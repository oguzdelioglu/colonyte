// Tasks for two: two members of a party choose one from a list, and those who are beside each other are asked now and then
// whether they want to do something together. Most of them are work: each of the two has a part of their own, and only both
// can finish it. In a contest the two play against each other. The server plays by these numbers, the page and the guide
// show them.
import type { Adventure } from './adventures.ts';

/** Work for two. */
export const COMMON_TASKS = [
  'relay',
  'mouth',
  'find',
  'carry',
  'lantern',
  'convoy',
  'duet',
  'decoy',
  'cluster',
  'harvest',
] as const;
/** Friendly contests. Both are rewarded, whoever wins. */
export const CONTESTS = ['ringrace', 'pollenrace', 'tag'] as const;
/** Work for two that there is only as a chapter of an adventure, see adventures.ts. */
export const STORY_TASKS = ['trail', 'care', 'wake'] as const;
export const JOINT_TASKS = [...COMMON_TASKS, ...CONTESTS, ...STORY_TASKS] as const;
export type JointTask = (typeof JOINT_TASKS)[number];
export type Contest = (typeof CONTESTS)[number];
export const isJointTask = (name: string): name is JointTask => (JOINT_TASKS as readonly string[]).includes(name);
export const isContest = (name: string): name is Contest => (CONTESTS as readonly string[]).includes(name);

/** What two players can choose. Hornets gather nothing, have no comb and raise no bees: these are left for them. */
export const BEE_JOINT_TASKS: readonly JointTask[] = [...COMMON_TASKS, ...CONTESTS];
export const HORNET_JOINT_TASKS: readonly JointTask[] = ['relay', 'decoy', 'cluster', 'ringrace', 'tag'];

/** Seconds side by side until the game asks the two, to answer the question, and until a task has to be finished. */
export const JOINT = { beside: 60, answer: 30, limit: 420 } as const;

/** What one of the two has to do right now, for each task. The page has a text and a way for every one of them. */
export const JOINT_PARTS = {
  relay: ['fly', 'wait'],
  mouth: ['drink', 'home', 'await', 'give', 'take', 'store', 'stay'],
  find: ['home', 'await', 'dance', 'follow', 'seek', 'gather', 'rest'],
  carry: ['take', 'hold', 'catch', 'bring', 'drop'],
  lantern: ['pick', 'dark', 'shine', 'near'],
  convoy: ['meet', 'await', 'lead', 'pause', 'follow', 'fetch'],
  duet: ['meet', 'await', 'beat', 'listen'],
  decoy: ['near', 'lure', 'strike'],
  cluster: ['home', 'await', 'near', 'warm'],
  harvest: ['gather', 'alone', 'hide', 'guard', 'return', 'defend'],
  ringrace: ['start', 'await', 'ready', 'fly'],
  pollenrace: ['start', 'await', 'ready', 'pick'],
  tag: ['start', 'await', 'ready', 'chase', 'flee', 'outside'],
  trail: ['home', 'await', 'dance', 'follow', 'seek', 'sniff', 'rest'],
  care: ['drink', 'feed', 'warm', 'watch'],
  wake: ['home', 'await', 'warm', 'watch'],
} as const satisfies Record<JointTask, readonly string[]>;
export type JointPart = (typeof JOINT_PARTS)[JointTask][number];

/** What is missing so that a task could begin right now: weather, daylight or the night, flowers, an animal, a known place. */
export type Obstacle = 'rain' | 'dark' | 'light' | 'cold' | 'warm' | 'flowers' | 'animal' | 'place';
/** Why somebody can begin nothing right now: something urgent, no flight so far, a task for two that is going on. */
export type Hindrance = 'busy' | 'new' | 'going';

/** What two players could do together right now. */
export interface Possibilities {
  /** The body of the other one. 0: nobody is here. */
  id: number;
  /** Both sit at one screen: whatever one of them chooses begins at once. Otherwise the other one is asked. */
  s?: 1;
  /** Why nothing can begin, and whether that is because of the other one. */
  w?: Hindrance;
  o?: 1;
  /** Every task with what is missing for it. '': nothing. */
  l: [k: JointTask, missing: Obstacle | ''][];
  /** Every adventure of the two: its next chapter, what is missing for that, and the day on which the two have finished it
   *  for the first time, counted from 1970. 0: not yet. */
  a?: [adventure: Adventure, chapter: number, missing: Obstacle | '', day: number][];
}

/** What becomes of a question or of a task. It comes with the name of the other one. */
export type JointNews =
  /** the question is on its way */
  | 'asked'
  /** the other one has agreed, is busy, does not want to, or has not answered */
  | 'ready'
  | 'busy'
  | 'declined'
  | 'silent'
  /** the player has asked only a moment ago */
  | 'wait'
  /** the task is over: the other one has given it up or is not there any more, the time is up, or it cannot be done now */
  | 'left'
  | 'gone'
  | 'over'
  | 'impossible';

/** What happens in the middle of a task, where the page has to do more than to show the next step. */
export type JointEvent =
  /** contest: it begins in `s` seconds, one of the two has left the start, it has begun */
  | 'ready'
  | 'halt'
  | 'go'
  /** tag: `id` has been caught and has to catch now */
  | 'caught'
  /** heavy load: both have taken it, it has slipped out of the hand of `id` */
  | 'lifted'
  | 'slipped'
  /** lantern: the two have changed places, and `id` has the light */
  | 'changed'
  /** convoy: the young bee `id` has strayed, and is back */
  | 'strayed'
  | 'fetched'
  /** wing duet: `id` has hit the beat, which makes `n`, or has missed it */
  | 'beat'
  | 'missed'
  /** trail: `id` has found the trace number `n` */
  | 'found'
  /** waking: the numb bee `id` has come round, which makes `n` */
  | 'woken';

/** Relay race: the rings are flown in turn. The clock starts at the first one. */
export const RELAY = { seconds: 45 } as const;
/** From mouth to mouth: share of a crop that the giver needs, share that is passed on, and levels the other one stores. */
export const MOUTH = { crop: 0.5, portion: 0.3, levels: 6 } as const;
/** Found by a dance: circuits to follow, distance from the flowers (cm), and nectar or pollen for each of the two. */
export const FIND = { circuits: 2, near: 140, each: 4 } as const;
/** Decoy: hits that are needed for each animal, and how long after an attack it still looks at the one it was aimed at (s). */
export const DECOY = { hits: { mantis: 4, lizard: 3, dragonfly: 3 }, attention: 6 } as const;
/** Cluster: seconds of shivering side by side, and how near that is (cm). */
export const CLUSTER = { seconds: 20, near: 8 } as const;
/** Guarded harvest: nectar and pollen in all, how near the guard has to be (cm), and stings that drive a robber away. */
export const HARVEST = { units: 6, near: 60, stings: 2 } as const;
/**
 * Heavy load: length of the twig, how near a bee has to come to an end to take it, and at which distance between the two it
 * slips out of their hands after `slip` seconds (cm). Factors on the speed: with the load, for whoever pulls away from the
 * other one, and for the one who holds it alone. And how near its middle has to come to where it is dropped (cm). The end
 * that nobody holds hangs so far below the one who has the other end (cm).
 */
export const CARRY = {
  length: 8,
  hangs: 7.6,
  reach: 5,
  stretch: 17,
  slip: 0.8,
  pace: 0.55,
  tow: 0.26,
  alone: 0.35,
  near: 22,
} as const;
/** Lantern: nectar and pollen in all, and how far the light reaches (cm). Half-way the two change places. */
export const LANTERN = { units: 8, light: 26 } as const;
/** Convoy: young bees, how near they have to be to count (cm), how near the other one has to come to one that has strayed
 *  (cm), and after which rings that happens. */
export const CONVOY = { young: 4, near: 55, touch: 7, straysAfter: [1, 3, 4] } as const;
/** Wing duet: beats in all, and seconds that the first and the last one take. */
export const DUET = { beats: 12, first: 1.7, last: 1 } as const;
/** Whoever fans at the entrance gets faster with every beat, from the first one to the last one of `all`. */
export const secondsOfBeat = (beats: number, all: number = DUET.beats) =>
  DUET.first + ((DUET.last - DUET.first) * Math.min(beats, all - 1)) / Math.max(1, all - 1);

/** Trail: traces that each of the two finds, how far from the flowers the first one is, and how near a bee has to come (cm),
 *  and how long it has to stay there (s). */
export const TRAIL = { traces: 3, from: 120, near: 13, sniff: 1.2 } as const;
/** Care: share of a crop that is needed for the exhausted bee, share that she drinks, seconds of warmth that she needs, and
 *  how near she has to be for that (cm). */
export const CARE = { crop: 0.5, portion: 0.3, seconds: 12, near: 7 } as const;
/** Waking: numb bees, and the time within which both have to warm the same one (s). */
export const WAKE = { bees: 3, together: 8 } as const;

/** All contests: how near the two have to be to the start (cm), seconds to read what it is about, and seconds of counting
 *  down. */
export const CONTEST = { start: 24, rules: 3.5, countdown: 3 } as const;
/** Race for pollen: how long it takes (s), and grains in one unit of pollen. Five units fill the baskets of a bee. */
export const POLLEN_RACE = { seconds: 90, grains: 10 } as const;
/** Tag: how long it takes, and how long nobody can be caught after a touch (s). How near a touch is, and the radius of the
 *  field (cm). Whoever has to catch flies a little faster. */
export const TAG = { seconds: 60, grace: 2, touch: 5.5, field: 150, speed: 1.12 } as const;
