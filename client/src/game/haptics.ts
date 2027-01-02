// Vibration: short patterns on a phone, the two motors of the gamepad. The player can switch it off.
import { clamp } from '../engine/math.ts';
import { shell } from '../platform/shell.ts';
import { settings } from '../ui/store.ts';
import { deviceInUse } from './device.ts';
import { pads } from './pads.ts';

interface Pattern {
  /** Vibration and pause in turn, in ms. */
  phone: number[];
  /** Strength of the heavy and the light motor of the gamepad, 0..1. */
  heavy: number;
  light: number;
  durationMs: number;
}

const pattern = (phone: number[], heavy: number, light: number, durationMs: number): Pattern => ({
  phone,
  heavy,
  light,
  durationMs,
});

/** The harder the blow the longer it lasts, and a heavy one strikes twice. */
function hurtPattern(damage: number): Pattern {
  const strength = clamp(damage / 30, 0.25, 1);
  const phone =
    damage > 22 ? [Math.round(70 * strength), 40, Math.round(40 * strength)] : [Math.round(30 + 45 * strength)];
  return pattern(phone, 0.35 + 0.65 * strength, 0.5 * strength, 120 + 160 * strength);
}

const PATTERNS: Record<string, (value: number) => Pattern> = {
  hurt: hurtPattern,
  hit: () => pattern([18], 0.25, 0.7, 70),
  soften: () => pattern([28], 0.6, 0.5, 100),
  clasp: () => pattern([30, 30, 50], 0.7, 0.6, 260),
  end: () => pattern([24, 30, 60], 0.9, 0.7, 220),
  grabbed: () => pattern([60, 30, 60, 30, 90], 1, 0.8, 420),
  dodge: () => pattern([14], 0.1, 0.6, 90),
  warn: () => pattern([22, 60, 22], 0.3, 0.3, 160),
  land: () => pattern([9], 0.12, 0.2, 45),
  grounded: () => pattern([10, 50, 10], 0.12, 0.3, 120),
  beat: (value) => pattern([Math.round(6 + 12 * value)], 0.28 * value, 0, 70),
  done: () => pattern([12, 45, 12, 45, 28], 0.15, 0.55, 240),
  level: () => pattern([16, 40, 16, 40, 16, 40, 50], 0.3, 0.7, 380),
  tap: () => pattern([8], 0, 0.15, 30),
  ring: () => pattern([12], 0.05, 0.4, 60),
  zone: () => pattern([9], 0, 0.3, 45),
  fine: () => pattern([10, 30, 16], 0.1, 0.5, 90),
  sip: () => pattern([4], 0, 0.14, 35),
  gathered: () => pattern([10, 40, 10], 0.05, 0.35, 110),
  full: () => pattern([14, 40, 14, 40, 26], 0.2, 0.5, 200),
  stored: () => pattern([12, 40, 20], 0.3, 0.3, 140),
  dash: () => pattern([10], 0.15, 0.35, 70),
  aim: () => pattern([14, 40, 14], 0.35, 0.5, 140),
  crit: () => pattern([30, 20, 40], 0.8, 0.9, 160),
  offer: () => pattern([8], 0, 0.2, 40),
  event: () => pattern([20, 50, 20, 50, 40], 0.4, 0.5, 320),
  count: () => pattern([10], 0.1, 0.3, 60),
  go: () => pattern([30], 0.4, 0.6, 180),
  note: () => pattern([8], 0.08, 0.3, 60),
  offbeat: () => pattern([24, 30, 24], 0.3, 0.1, 140),
  tag: () => pattern([30, 30, 30], 0.6, 0.6, 180),
  scent: (value) => pattern([5 + 3 * value], 0.04, 0.12 + 0.08 * value, 60),
  lift: () => pattern([14, 40, 14], 0.35, 0.3, 160),
};

let busyUntil = 0;
let currentWeight = 0;

/** Plays a pattern on the device in use. A light one does not interrupt a heavier one. */
export function buzz(name: string, value = 0) {
  if (!settings.buzz) return;
  const create = PATTERNS[name];
  if (!create) return;
  const next = create(value);
  const now = performance.now();
  const weight = next.heavy + next.light;
  if (now < busyUntil && weight < currentWeight) return;
  busyUntil = now + next.durationMs;
  currentWeight = weight;
  if (deviceInUse() === 'pad') {
    pads.rumble(next.durationMs, next.heavy, next.light);
    return;
  }
  try {
    if (shell?.vibrate) shell.vibrate(next.phone);
    else navigator.vibrate?.(next.phone);
  } catch {
    /* no vibration */
  }
}
