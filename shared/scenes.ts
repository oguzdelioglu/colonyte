// Livelier tasks: each of them is a small scene with places or beings of its own. Like all other work a bee can do them
// alone, and a party shares them. The server plays by these numbers, the page and the guide show them, see server/scenes/.

export const SCENE_TASKS = [
  'breeze',
  'hungry',
  'shift',
  'inspect',
  'beetle',
  'butterfly',
  'young',
  'stray',
  'cobweb',
  'scout',
  'mothhunt',
  'lights',
] as const;
export type SceneTask = (typeof SCENE_TASKS)[number];
const NAMES: ReadonlySet<string> = new Set(SCENE_TASKS);
export const isSceneTask = (name: string): name is SceneTask => NAMES.has(name);

/** What the player has to do right now, for each task. The page has a text and a way for every one of them. */
export const SCENE_PARTS = {
  breeze: ['stand', 'beat'],
  hungry: ['brood', 'seek'],
  // at the place where the foragers land, one of them waits, or the crop has no more room
  shift: ['stand', 'wait', 'take', 'store'],
  // on the landing board, a visitor waits to be checked, or a robber has been found out
  inspect: ['stand', 'wait', 'check', 'drive'],
  // the beetle is not there yet, runs about, or is between the jaws. Or the others carry the last ones
  beetle: ['comb', 'chase', 'carry', 'watch'],
  // it flutters about somewhere else, or right ahead
  butterfly: ['find', 'chase'],
  // in front of the entrance, ahead of the young ones, until all are there again, back to the one that has strayed, or
  // beside whoever flies ahead
  young: ['meet', 'lead', 'pause', 'fetch', 'escort'],
  // at the next trace of her, then food or warmth for her, and home
  stray: ['sniff', 'feed', 'warm', 'bring'],
  // the web is far away, or its threads are within reach
  cobweb: ['find', 'cut'],
  // the flowers have not been found, and then back home, and on the comb. Or somebody else dances
  scout: ['seek', 'home', 'dance', 'watch'],
  // in front of the home, no moth is there yet, or one is on its way in
  mothhunt: ['stand', 'wait', 'catch'],
  // to the next light, and at the end onto the flower
  lights: ['follow', 'land'],
} as const satisfies Record<SceneTask, readonly string[]>;
export type ScenePart = (typeof SCENE_PARTS)[SceneTask][number];

/** What happens in the middle of a task, where the page has to do more than to show the next step. */
export type SceneEvent =
  /** fresh air: the player `id` has hit the beat, which makes `n`, or has missed it */
  | 'beat'
  | 'missed'
  /** somebody has come and waits for the player: the bee `id` */
  | 'came'
  /** nectar shift: a forager has waited too long and has flown off */
  | 'left'
  /** at the entrance: the visitor belongs to the hive, or is a robber, who has been driven away or has got in */
  | 'friendly'
  | 'robber'
  | 'driven'
  | 'slipped'
  /** the player `id` has caught a beetle, or the player has reached for it in vain */
  | 'grabbed'
  | 'escaped'
  /** the player `id` has touched the butterfly, which makes `n` */
  | 'touched'
  /** the player `id` has caught a moth, or one has got in */
  | 'caught'
  | 'flewin'
  /** the young bee `id` has strayed, or somebody has fetched it back */
  | 'strayed'
  | 'fetched'
  /** the player `id` has found a trace, which makes `n`, and the lost bee `id` has come round */
  | 'traced'
  | 'helped'
  /** the player `id` has cut a thread, which makes `n`. The bee `id` is free, or the spider has been faster */
  | 'cut'
  | 'freed'
  | 'taken'
  /** the player `id` has found the new flowers */
  | 'discovered'
  /** the player `id` has reached a light, which makes `n`, and then the flower */
  | 'lit'
  | 'bloomed';

/** Fresh air: beats in time. */
export const BREEZE = { beats: 6 } as const;

/** Hungry larvae: so many, and each of them has to be found first. */
export const HUNGRY = { larvae: 4 } as const;

/** Nectar shift: so many foragers, each of them waits so long (s), and brings this share of a full crop. */
export const SHIFT = { foragers: 4, patience: 14, load: 0.15 } as const;

/** At the entrance: so many visitors. One of `every` so many is a robber, who slips in when nobody finds out in time (s). */
export const INSPECT = { visitors: 4, every: 3, patience: 20 } as const;

/** Hive beetle: so many of them. A press of the key within this distance catches it, and a little farther away it only
 *  startles it (cm). */
export const BEETLE = { beetles: 1, grasp: 2.8, startled: 5.5 } as const;

/** Butterfly: so many touches, each from within this distance (cm). It needs no key. */
export const BUTTERFLY = { touches: 3, reach: 5.5 } as const;

/** Moths at night: so many of them, caught by a touch from within this distance (cm) before they get in. */
export const MOTHS = { moths: 4, reach: 5.5 } as const;

/**
 * First flight of so many young bees: a ring counts when all of them are within `near` cm of whoever flies ahead. After so
 * many rings one strays, and follows again when somebody comes within `touch` cm.
 */
export const YOUNG = { bees: 3, near: 55, touch: 7, straysAfter: [1, 3] } as const;

/**
 * Lost bee: so many traces, each has to be smelled for `sniff` s from within `near` cm. Food brings her round at once, and
 * warmth from within `beside` cm in `warming` s. She is at home when she is within `follows` cm of whoever leads her there.
 */
export const STRAY = { traces: 3, near: 13, sniff: 1, beside: 6, warming: 4, follows: 55 } as const;

/** Bee in a web: so many threads, and each can be cut from within `reach` cm. The spider needs so many seconds to her, and
 *  sets out when somebody is within `near` cm of the web. */
export const COBWEB = { threads: 4, reach: 5, seconds: 30, near: 60 } as const;

/** New field: it has to be found, and then somebody dances. */
export const SCOUT = { steps: 2 } as const;

/** Way of lights: so many of them, each within so many cm, and then the flower. */
export const LIGHTS = { lights: 5, reach: 13 } as const;

/** What has to be found by its smell alone: from so far away it can be noticed, and from so near it can be seen (cm). */
export const SMELLS = {
  hungry: { range: 18, near: 2.2 },
  scout: { range: 700, near: 45 },
} as const;
