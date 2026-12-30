// What can be changed in the studio. Scripts set these values through `window.studio.S`.
import { Mode } from '../../../shared/actions.ts';
import type { Quality } from '../engine/quality.ts';

/** One bee, all movements side by side, or a crowd. scripts/studio-shots.ts uses the name of the crowd. */
export const View = { single: 'single', gallery: 'gallery', crowd: 'crowd' } as const;
export type View = (typeof View)[keyof typeof View];

/** How a bee moves: on its place, in a figure of eight, in a circle on foot, landing, or all over the area. */
export type Path = 'none' | 'eight' | 'walk' | 'dive' | 'roam';

export const defaultSettings = (quality: Quality) => ({
  view: View.single as View,
  /** species, action, movement mode and path of the single bee */
  sp: 0 as number,
  act: 0,
  mode: Mode.fly as number,
  path: 'none' as Path,
  /** time of day and clouds, 0..1 */
  day: 0.4,
  cloud: 0.15,
  /** height of the hills */
  hill: 1,
  age: 0,
  wet: 0,
  pollen: 0.7,
  nectar: 0,
  dust: 0.2,
  /** speed of time, 1: normal */
  slow: 1,
  /** direction and distance of the camera from the single bee */
  yaw: 0.65,
  pitch: 0.28,
  dist: 6.2,
  aperture: 1,
  inside: 0,
  heat: 0,
  wear: 0,
  /** number of bees in the crowd */
  count: 40,
  /** draws all the time; false: only through `studio.step` */
  auto: true,
  /** pixels of the picture per pixel of the page */
  res: Math.min(devicePixelRatio, quality.dpr),
});

export type Settings = ReturnType<typeof defaultSettings>;
