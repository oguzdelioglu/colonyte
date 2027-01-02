// Livelier tasks: each of them is a small scene with places or beings of its own. Like all other work a bee can do them
// alone, and a party shares them. The server plays by these numbers, the page and the guide show them, see server/scenes/.

export const SCENE_TASKS = ['breeze', 'hungry'] as const;
export type SceneTask = (typeof SCENE_TASKS)[number];
const NAMES: ReadonlySet<string> = new Set(SCENE_TASKS);
export const isSceneTask = (name: string): name is SceneTask => NAMES.has(name);

/** What the player has to do right now, for each task. The page has a text and a way for every one of them. */
export const SCENE_PARTS = {
  breeze: ['stand', 'beat'],
  hungry: ['brood', 'seek'],
} as const satisfies Record<SceneTask, readonly string[]>;
export type ScenePart = (typeof SCENE_PARTS)[SceneTask][number];

/** What happens in the middle of a task, where the page has to do more than to show the next step. */
export type SceneEvent =
  /** fresh air: the player `id` has hit the beat, which makes `n`, or has missed it */
  'beat' | 'missed';

/** Fresh air: beats in time. */
export const BREEZE = { beats: 6 } as const;

/** Hungry larvae: so many, and each of them has to be found first. */
export const HUNGRY = { larvae: 4 } as const;

/** What has to be found by its smell alone: from so far away it can be noticed, and from so near it can be seen (cm). */
export const SMELLS = {
  hungry: { range: 18, near: 2.2 },
} as const;
