// Quality level that fits the device, and a resolution that follows the frame time.
import { caps } from './gl.ts';
import { clamp } from './math.ts';

export interface Quality {
  name: 'high' | 'mid' | 'low';
  /** samples per pixel */
  msaa: number;
  /** highest device pixel ratio */
  dpr: number;
  /** hairs of the player's own bee */
  heroHair: number;
  /** hairs of the bees near by */
  nearHair: number;
  /** up to this distance bees have hairs */
  hairDist: number;
  /** density of the grass */
  grass: number;
  grassDist: number;
  /** number and size (pixels) of the shadow cascades */
  cascades: number;
  shadow: number;
  /** depth of field: off, simple, full */
  dof: 0 | 1 | 2;
  bloom: boolean;
  /** most detailed model that is used */
  heroLod: number;
  /** blurred copies of a beating wing */
  wings: number;
  /** relief of the shell */
  bump: boolean;
  particles: number;
  wingTex: [number, number];
  /** samples of the macro picture on the start screen */
  portraitN: number;
}

export const HIGH: Quality = {
  name: 'high',
  msaa: 4,
  dpr: 2,
  heroHair: 57000,
  nearHair: 6500,
  hairDist: 34,
  grass: 1,
  grassDist: 1,
  cascades: 3,
  shadow: 2048,
  dof: 2,
  bloom: true,
  heroLod: 1,
  wings: 16,
  bump: true,
  particles: 1,
  wingTex: [1024, 512],
  portraitN: 8,
};

export const MID: Quality = {
  name: 'mid',
  msaa: 2,
  dpr: 1.25,
  heroHair: 24000,
  nearHair: 2600,
  hairDist: 22,
  grass: 0.55,
  grassDist: 0.8,
  cascades: 2,
  shadow: 1536,
  dof: 1,
  bloom: true,
  heroLod: 1,
  wings: 9,
  bump: true,
  particles: 0.6,
  wingTex: [1024, 512],
  portraitN: 8,
};

export const LOW: Quality = {
  name: 'low',
  msaa: 2,
  dpr: 1,
  heroHair: 9000,
  nearHair: 900,
  hairDist: 13,
  grass: 0.24,
  grassDist: 0.6,
  cascades: 1,
  shadow: 1024,
  dof: 0,
  bloom: true,
  heroLod: 2,
  wings: 5,
  bump: false,
  particles: 0.35,
  wingTex: [512, 256],
  portraitN: 8,
};

// ---- detection ----

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|basic render/;
const FAST_DESKTOP_GPU = /apple m\d|rtx|radeon rx (6|7|8|9)|geforce (gtx 1[06]|rtx)|arc/;
const FAST_MOBILE_GPU = /a1[7-9]|a2\d|m\d|adreno \(tm\) [78]\d\d/;
/** Short screen sides of the iPhones with Dynamic Island: A16 or newer. */
const FAST_IPHONE_WIDTHS = [393, 402, 420, 430, 440];
const MIN_IPAD_WIDTH = 820;
const LITTLE_MEMORY_GB = 4;
const ASSUMED_MEMORY_GB = 8;

/** iOS calls every GPU 'Apple GPU', so the size of the screen has to tell the devices apart. */
function isFastAppleDevice(renderer: string): boolean {
  if (!renderer.startsWith('apple gpu')) return false;
  const shortSide = Math.min(screen.width, screen.height);
  return FAST_IPHONE_WIDTHS.includes(shortSide) || shortSide >= MIN_IPAD_WIDTH;
}

const detectTouchQuality = (renderer: string): Quality =>
  isFastAppleDevice(renderer) || FAST_MOBILE_GPU.test(renderer)
    ? { ...MID, msaa: 2, grass: 0.4, heroHair: 14000 }
    : { ...LOW };

function detectDesktopQuality(renderer: string): Quality {
  if (SOFTWARE_RENDERER.test(renderer)) return { ...LOW, msaa: 0 };
  if (FAST_DESKTOP_GPU.test(renderer)) return { ...HIGH };
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? ASSUMED_MEMORY_GB;
  return memory <= LITTLE_MEMORY_GB ? { ...LOW } : { ...MID };
}

/**
 * lower: start one level below, because the last session was too slow even at the lowest resolution, or because the
 * computer has to draw two halves.
 */
export function detectQuality(force?: string | null, lower = false): Quality {
  if (!force && lower) return detectQuality().name === 'high' ? { ...MID } : { ...LOW };
  if (force === 'high') return { ...HIGH };
  if (force === 'mid') return { ...MID };
  if (force === 'low') return { ...LOW };
  const renderer = caps.renderer.toLowerCase();
  const isTouch = matchMedia('(pointer:coarse)').matches;
  return isTouch ? detectTouchQuality(renderer) : detectDesktopQuality(renderer);
}

// ---- settings of the player ----

/** Changes to the level. Grass and hair apply when the scene is built; shadow and depth of field also later. */
export interface Tune {
  grass: number;
  hair: number;
  shadow: number;
  dof: boolean;
}

const REDUCED_SHADOW_SIZE = 1024;

export function tune(base: Quality, settings: Tune): Quality {
  const tuned = { ...base };
  tuned.grass *= settings.grass;
  tuned.grassDist *= 0.7 + 0.3 * settings.grass;
  tuned.heroHair = Math.round(tuned.heroHair * settings.hair);
  tuned.nearHair = Math.round(tuned.nearHair * settings.hair);
  if (!settings.dof) tuned.dof = 0;
  if (settings.shadow < 1) {
    tuned.cascades = 1;
    tuned.shadow = Math.min(tuned.shadow, REDUCED_SHADOW_SIZE);
  }
  return tuned;
}

// ---- dynamic resolution ----

const MIN_SCALE = 0.6;
/** Longer frames are pauses, for example a hidden tab, and do not count. */
const PAUSE_MS = 200;
/** The average of this many frames decides. */
const FRAMES_PER_DECISION = 40;
const TOO_SLOW = 1.22;
const FAST_ENOUGH = 1.03;

/** Moves the resolution between 0.6 and 1 to hold the wanted frame time. */
export class Governor {
  scale = 1;
  /** grows while even the lowest resolution is too slow */
  strain = 0;
  /** wanted frame time in milliseconds */
  target: number;
  private totalMs = 0;
  private frames = 0;
  /** decisions to skip after a change */
  private cooldown = 0;

  constructor(targetMs = 16.7) {
    this.target = targetMs;
  }

  /** Takes the time of a frame. Returns true if the resolution has changed. */
  tick(ms: number): boolean {
    if (ms > PAUSE_MS) return false;
    this.totalMs += ms;
    this.frames++;
    if (this.frames < FRAMES_PER_DECISION) return false;
    const average = this.totalMs / this.frames;
    this.totalMs = 0;
    this.frames = 0;
    if (this.cooldown > 0) {
      this.cooldown--;
      return false;
    }
    if (average > this.target * TOO_SLOW) {
      if (this.scale > MIN_SCALE + 0.01) return this.rescale(0.88, 1);
      this.strain++;
      return false;
    }
    if (average < this.target * FAST_ENOUGH && this.scale < 1) return this.rescale(1.05, 3);
    return false;
  }

  private rescale(factor: number, cooldown: number): true {
    this.scale = clamp(this.scale * factor, MIN_SCALE, 1);
    this.cooldown = cooldown;
    return true;
  }
}
