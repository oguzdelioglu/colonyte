// Tasks for two: two members of a party choose one from a list, and those who are beside each other are asked now and then
// whether they want to do something together. Each of them has a part of their own, and only both can finish it. The server
// plays by these numbers, the page and the guide show them.

export const JOINT_TASKS = ['relay', 'mouth', 'find', 'decoy', 'cluster', 'harvest'] as const;
export type JointTask = (typeof JOINT_TASKS)[number];
export const isJointTask = (name: string): name is JointTask => (JOINT_TASKS as readonly string[]).includes(name);

/** Hornets gather nothing and have no comb: these are left for them. */
export const HORNET_JOINT_TASKS: readonly JointTask[] = ['relay', 'decoy', 'cluster'];

/** Seconds side by side until the game asks the two, to answer the question, and until a task has to be finished. */
export const JOINT = { beside: 60, answer: 30, limit: 420 } as const;

/** What one of the two has to do right now, for each task. The page has a text and a way for every one of them. */
export const JOINT_PARTS = {
  relay: ['fly', 'wait'],
  mouth: ['drink', 'home', 'await', 'give', 'take', 'store', 'stay'],
  find: ['home', 'await', 'dance', 'follow', 'seek', 'gather', 'rest'],
  decoy: ['near', 'lure', 'strike'],
  cluster: ['home', 'await', 'near', 'warm'],
  harvest: ['gather', 'alone', 'hide', 'guard', 'return', 'defend'],
} as const satisfies Record<JointTask, readonly string[]>;
export type JointPart = (typeof JOINT_PARTS)[JointTask][number];

/** What is missing so that a task could begin right now: weather, daylight, flowers, an animal, a known place. */
export type Obstacle = 'rain' | 'dark' | 'cold' | 'warm' | 'flowers' | 'animal' | 'place';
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
