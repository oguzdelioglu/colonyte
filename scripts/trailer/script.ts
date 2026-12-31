// The script of the trailer: which recording is seen when, and how it looks. The texts and drawings on top are in
// edit/acts.ts, the times in timeline.ts.
import type { FormatName } from './formats.ts';
import { SCENES, STRIKE_AFTER } from './timeline.ts';

export type Language = 'en' | 'tr';

export interface SceneLook {
  exposure?: number;
  contrast?: number;
  saturation?: number;
  warmth?: number;
  /** Darkness from the top, the bottom, the left, and everywhere: more contrast for the texts. */
  shade?: [top: number, bottom: number, left: number, all: number];
  vignette?: number;
  glow?: number;
  blur?: number;
  /** Brighter shadows. */
  lift?: number;
}

export interface Scene {
  name: string;
  /** Name of the recording. */
  shot: string;
  from: number;
  until: number;
  /** First second of the recording that is used. */
  start: number;
  look: SceneLook;
  /** Zoom of the editor on top of the movement of the camera: at the beginning and at the end. */
  zoom?: [number, number];
  /** How this scene replaces the one before, and how many seconds before and after its beginning that takes. */
  entrance?: { kind: 'cells' | 'facets'; before: number; after: number; origin?: [number, number] };
}

/** When the creatures strike in the recordings, in seconds. */
const STRIKES: Record<FormatName, Record<'mantis' | 'frog' | 'dragonfly' | 'web', number>> = {
  wide: { mantis: 1.05, frog: 1.27, dragonfly: 0.8, web: 0.53 },
  tall: { mantis: 1.03, frog: 1.25, dragonfly: 0.8, web: 0.6 },
  feed: { mantis: 1.07, frog: 1.25, dragonfly: 0.73, web: 0.6 },
};

/** A small push at the beginning of a scene, on the beat. */
const PUNCH: [number, number] = [1.06, 1.015];
const HIVE: SceneLook = { exposure: 1.45, contrast: 0.32, saturation: 1.06, vignette: 0.55, glow: 0.25, lift: 0.18 };
const MEADOW: SceneLook = {
  exposure: 1.04,
  contrast: 0.42,
  saturation: 1.14,
  warmth: 0.12,
  vignette: 0.45,
  glow: 0.12,
};

export function scenes(format: FormatName): Scene[] {
  const isWide = format === 'wide';
  const strike = STRIKES[format];
  /** Texts stand on the left in the wide format and at the top in the others. */
  const forText = (top: number, left: number): SceneLook['shade'] => (isWide ? [0, 0, left, 0] : [top, 0, 0, 0]);
  return [
    {
      name: 'face',
      shot: 'face',
      from: SCENES.face,
      until: SCENES.hatch,
      start: 0,
      look: { exposure: 1.06, contrast: 0.35, saturation: 1.1, vignette: 0.3, glow: 0.12, shade: forText(0.25, 0.3) },
    },
    {
      name: 'hatch',
      shot: 'hatch',
      from: SCENES.hatch,
      until: SCENES.nurse,
      start: 0.25,
      look: { ...HIVE, shade: forText(0.55, 0.55) },
      zoom: [1.02, 1.08],
      entrance: { kind: 'facets', before: 0.32, after: 0.22 },
    },
    {
      name: 'nurse',
      shot: 'nurse',
      from: SCENES.nurse,
      until: SCENES.builder,
      start: 0.3,
      look: { ...HIVE, shade: forText(0.55, 0.55) },
      zoom: PUNCH,
    },
    {
      name: 'builder',
      shot: 'builder',
      from: SCENES.builder,
      until: SCENES.guard,
      start: 0.3,
      look: { ...HIVE, exposure: 1.3, shade: forText(0.55, 0.55) },
      zoom: PUNCH,
    },
    {
      name: 'guard',
      shot: 'guard',
      from: SCENES.guard,
      until: SCENES.takeoff,
      start: 0.3,
      look: { ...HIVE, exposure: 1.2, shade: forText(0.5, 0.55) },
      zoom: PUNCH,
    },
    {
      name: 'takeoff',
      shot: 'takeoff',
      from: SCENES.takeoff,
      until: SCENES.reveal,
      start: 0,
      look: { ...HIVE, exposure: 1.3, shade: forText(0.3, 0.3) },
      zoom: [1, 1.5],
    },
    {
      name: 'reveal',
      shot: 'reveal',
      from: SCENES.reveal,
      until: SCENES.play,
      start: 0.2,
      look: { ...MEADOW, exposure: 0.98, warmth: 0.3, glow: 0.16, shade: [isWide ? 0.5 : 0.42, 0, 0, 0.04] },
    },
    {
      name: 'play',
      shot: 'reveal',
      from: SCENES.play,
      until: SCENES.seasons,
      start: 4.2,
      look: { ...MEADOW, exposure: 0.72, blur: 1, shade: [0.2, 0.3, 0, 0.12] },
      zoom: [1.1, 1.14],
    },
    {
      name: 'seasons',
      shot: 'seasons',
      from: SCENES.seasons,
      until: SCENES.dance,
      start: 0,
      look: { ...MEADOW, warmth: 0, shade: isWide ? [0, 0.1, 0.5, 0] : [0.5, 0, 0, 0] },
      entrance: { kind: 'cells', before: 0.25, after: 0.2, origin: [0.5, 0.5] },
    },
    {
      name: 'dance',
      shot: 'dance',
      from: SCENES.dance,
      until: SCENES.players,
      start: 0.3,
      look: { ...HIVE, exposure: 1.4, shade: isWide ? [0, 0, 0.6, 0] : [0.6, 0, 0, 0] },
      zoom: PUNCH,
    },
    {
      name: 'players',
      shot: 'formation',
      from: SCENES.players,
      until: SCENES.mantis,
      start: 0.3,
      look: { ...MEADOW, warmth: 0.1, shade: isWide ? [0.4, 0, 0, 0] : [0.5, 0, 0, 0] },
      entrance: { kind: 'cells', before: 0.25, after: 0.2, origin: [0.55, 0.5] },
    },
    {
      name: 'mantis',
      shot: 'mantis',
      from: SCENES.mantis,
      until: SCENES.frog,
      start: strike.mantis - STRIKE_AFTER,
      look: { ...MEADOW, contrast: 0.55, vignette: 0.7, shade: [0.35, 0.35, 0, 0] },
      zoom: PUNCH,
    },
    {
      name: 'frog',
      shot: 'frog',
      from: SCENES.frog,
      until: SCENES.dragonfly,
      start: strike.frog - STRIKE_AFTER,
      look: { ...MEADOW, contrast: 0.55, vignette: 0.7, shade: [0.35, 0.35, 0, 0] },
      zoom: PUNCH,
    },
    {
      name: 'dragonfly',
      shot: 'dragonfly',
      from: SCENES.dragonfly,
      until: SCENES.web,
      start: strike.dragonfly - STRIKE_AFTER,
      look: { ...MEADOW, contrast: 0.55, vignette: 0.7, shade: [0.35, 0.35, 0, 0] },
      zoom: PUNCH,
    },
    {
      name: 'web',
      shot: 'web',
      from: SCENES.web,
      until: SCENES.siege,
      start: strike.web - STRIKE_AFTER,
      look: { ...MEADOW, contrast: 0.55, vignette: 0.7, shade: [0.35, 0.35, 0, 0] },
      zoom: PUNCH,
    },
    {
      name: 'siege',
      shot: 'siege',
      from: SCENES.siege,
      until: SCENES.ball,
      start: 0.4,
      look: { ...HIVE, exposure: 1.12, contrast: 0.45, shade: isWide ? [0, 0.3, 0.4, 0] : [0.4, 0.2, 0, 0] },
      zoom: [1.02, 1.12],
    },
    {
      name: 'ball',
      shot: 'ball',
      from: SCENES.ball,
      until: SCENES.hornet,
      start: 0.3,
      look: { ...MEADOW, contrast: 0.5, vignette: 0.6, shade: isWide ? [0, 0, 0.45, 0] : [0.45, 0, 0, 0] },
      zoom: [1.12, 1.02],
    },
    {
      name: 'hornetFace',
      shot: 'hornetFace',
      from: SCENES.hornet,
      until: SCENES.hornet + 1,
      start: 0.2,
      look: { exposure: 0.95, contrast: 0.6, saturation: 1.12, vignette: 0.75, glow: 0.12, shade: forText(0.35, 0.4) },
      zoom: [1.12, 1.04],
    },
    {
      name: 'hornet',
      shot: 'hornet',
      from: SCENES.hornet + 1,
      until: SCENES.start,
      start: 0.8,
      look: { ...MEADOW, contrast: 0.6, warmth: 0.3, vignette: 0.7, shade: forText(0.4, 0.45) },
      zoom: [1.1, 1.02],
    },
    {
      name: 'start',
      shot: 'hero',
      from: SCENES.start,
      until: SCENES.end,
      start: -SCENES.end + SCENES.start,
      look: { exposure: 0.8, contrast: 0.3, saturation: 1.08, vignette: 0.4, blur: 1, shade: [0.1, 0.25, 0, 0.1] },
      entrance: { kind: 'cells', before: 0.05, after: 0.35, origin: [0.5, 0.5] },
    },
    {
      name: 'end',
      shot: 'hero',
      from: SCENES.end,
      until: 1e9,
      start: 0,
      look: {
        exposure: 1.04,
        contrast: 0.35,
        saturation: 1.1,
        vignette: 0.35,
        glow: 0.12,
        shade: isWide ? [0, 0, 0.42, 0] : [0, 0.45, 0, 0],
      },
    },
  ];
}
