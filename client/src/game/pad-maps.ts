// The buttons of a gamepad by their place. Browsers know the order of most pads ("standard" mapping). For the others the
// player shows every button once, and the result is kept under the name of the pad.
import { load, save } from '../ui/storage.ts';

/** The places of the buttons, in the order of the standard mapping. South is the lowest of the four round buttons. */
export const PAD_BUTTONS = [
  'south',
  'east',
  'west',
  'north',
  'l1',
  'r1',
  'l2',
  'r2',
  'view',
  'menu',
  'l3',
  'r3',
  'dpadUp',
  'dpadDown',
  'dpadLeft',
  'dpadRight',
] as const;
export type PadButton = (typeof PAD_BUTTONS)[number];
/** This button opens and closes the pause menu. It cannot be given to anything else. */
export const PAUSE_BUTTON: PadButton = 'menu';
/** The button that does the work of another one, by the usual place of that work. */
export type PadKeys = Partial<Record<PadButton, PadButton>>;

/** The axes of the sticks, in the order of the standard mapping. Right and down are positive. */
export const PAD_AXES = ['leftX', 'leftY', 'rightX', 'rightY'] as const;
export type PadAxis = (typeof PAD_AXES)[number];

/** A button by its number, or an axis that counts as pressed near `at`, for example one direction of the cross. */
export type ButtonSource = { button: number } | { axis: number; at: number; reach: number };
export interface AxisSource {
  axis: number;
  /** -1: the axis points the other way. */
  sign: 1 | -1;
}
export interface PadMap {
  buttons: Partial<Record<PadButton, ButtonSource>>;
  axes: Partial<Record<PadAxis, AxisSource>>;
}

const STORAGE_KEY = 'pads';
const MAX_MAPS = 12;
/** Higher numbers than these do not exist on real pads. */
const MAX_NUMBER = 64;

export const STANDARD_MAP: PadMap = {
  buttons: Object.fromEntries(PAD_BUTTONS.map((name, button) => [name, { button }])),
  axes: Object.fromEntries(PAD_AXES.map((name, axis) => [name, { axis, sign: 1 }])),
};

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < MAX_NUMBER;
const isReal = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function cleanButton(value: unknown): ButtonSource | null {
  const { button, axis, at, reach } = (value ?? {}) as Record<string, unknown>;
  if (isNumber(button)) return { button };
  return isNumber(axis) && isReal(at) && isReal(reach) ? { axis, at, reach } : null;
}

function cleanAxis(value: unknown): AxisSource | null {
  const { axis, sign } = (value ?? {}) as Record<string, unknown>;
  return isNumber(axis) ? { axis, sign: sign === -1 ? -1 : 1 } : null;
}

function cleanPart<Name extends string, Source>(
  names: readonly Name[],
  value: unknown,
  read: (source: unknown) => Source | null,
): Partial<Record<Name, Source>> {
  const stored = (value ?? {}) as Record<string, unknown>;
  const result: Partial<Record<Name, Source>> = {};
  for (const name of names) {
    const source = read(stored[name]);
    if (source) result[name] = source;
  }
  return result;
}

/** Buttons only change places with each other. Anything else would leave an action without a button. */
export function cleanPadKeys(value: unknown): PadKeys {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const entries = Object.entries(value) as [PadButton, PadButton][];
  const canMove = (name: PadButton) => name !== PAUSE_BUTTON && PAD_BUTTONS.includes(name);
  const from = new Set(entries.map(([usual]) => usual));
  const to = new Set(entries.map(([, button]) => button));
  const isExchange = from.size === to.size && from.size === entries.length && [...from].every((name) => to.has(name));
  return isExchange && [...from].every(canMove) ? Object.fromEntries(entries) : {};
}

/** Drops everything that is not a set-up. */
export function cleanPadMaps(value: unknown): Record<string, PadMap> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const entries = Object.entries(value as Record<string, unknown>).slice(-MAX_MAPS);
  return Object.fromEntries(
    entries.map(([id, map]) => {
      const { buttons, axes } = (map ?? {}) as Record<string, unknown>;
      return [
        id,
        { buttons: cleanPart(PAD_BUTTONS, buttons, cleanButton), axes: cleanPart(PAD_AXES, axes, cleanAxis) },
      ];
    }),
  );
}

export function loadPadMaps(): Record<string, PadMap> {
  try {
    return cleanPadMaps(JSON.parse(load(STORAGE_KEY) || '{}'));
  } catch {
    return {};
  }
}

export const savePadMaps = (maps: Record<string, PadMap>) => save(STORAGE_KEY, JSON.stringify(maps));
