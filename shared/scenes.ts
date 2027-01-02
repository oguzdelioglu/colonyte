// Livelier tasks: each of them is a small scene with places or beings of its own. Like all other work a bee can do them
// alone, and a party shares them. The server plays by these numbers, the page and the guide show them, see server/scenes/.

export const SCENE_TASKS = ['breeze', 'hungry', 'shift', 'inspect', 'beetle'] as const;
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
  | 'escaped';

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

/** What has to be found by its smell alone: from so far away it can be noticed, and from so near it can be seen (cm). */
export const SMELLS = {
  hungry: { range: 18, near: 2.2 },
} as const;
