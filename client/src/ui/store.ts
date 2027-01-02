// Settings of the player: their type, defaults and limits, and the saved choice.
import { PAD_KINDS, type PadKind } from '../game/pad-kinds.ts';
import { cleanPadKeys, type PadKeys } from '../game/pad-maps.ts';
import { FIRST_PERSON, load, onSavedElsewhere, personInUse, save } from './storage.ts';

export { load, save } from './storage.ts';

/** The names of the settings are also their names in the storage. */
export interface Settings {
  // ---- picture ----
  quality: '' | 'high' | 'mid' | 'low';
  /** Factor of the resolution. */
  res: number;
  /** Lowers the resolution by itself when frames take too long. */
  auto: boolean;
  /** 0: plain shadows, 1: the shadows of the quality level. */
  shadow: number;
  grass: number;
  hair: number;
  dof: boolean;
  bloom: number;
  light: number;
  /** Most frames per second; 0 is no limit. */
  fps: number;
  meter: boolean;

  // ---- camera ----
  /** Factor of the distance. */
  dist: number;
  /** Factor of the field of view. */
  fov: number;
  /** Offset of the height, -1..1. */
  height: number;
  /** Offset to one shoulder, -1..1. */
  side: number;
  /** How softly the camera follows, 0..1. */
  soft: number;
  /** How strongly the view turns to the direction of flight, 0..1. */
  follow: number;
  /** All motion of the camera. */
  shake: boolean;
  /** Strength of the shaking. */
  shakeK: number;
  /** How far the view widens at speed. */
  rush: number;
  /** How far the camera leans in a turn. */
  bank: number;
  /** Speed of looking around. */
  sens: number;
  /** Factor of the vertical speed. */
  sensY: number;
  /** Factor for touch. */
  sensT: number;
  invert: boolean;
  invertX: boolean;

  // ---- controls ----
  /** Main keys that the player changed, by action. */
  keys: Record<string, string>;
  /** Sprint is switched with a press instead of held. */
  runLock: boolean;
  /** A double tap of a movement key dashes. */
  tap2: boolean;
  /** Help with landing. */
  aidLand: boolean;
  /** Help with attacking. */
  aidFoe: boolean;
  /** Vibration of phone and gamepad. */
  buzz: boolean;
  /** Factor of the speed of looking around with a gamepad. */
  sensP: number;
  /** Share of the way of a stick that does nothing. */
  padDead: number;
  /** The right stick moves the bee and the left one turns the view. */
  padSwap: boolean;
  /** How the buttons of the gamepad look in the texts; '' follows the gamepad itself. */
  padLook: '' | PadKind;
  /** Buttons of the gamepad that have changed places. */
  padKeys: PadKeys;
  /** Size of the touch buttons. */
  pad: number;
  /** Opacity of the touch buttons. */
  padA: number;
  /** Touch buttons on the left side. */
  lefty: boolean;

  // ---- sound ----
  vol: number;
  /** Effects. */
  vFx: number;
  /** Wings. */
  vWing: number;
  /** Nature. */
  vAmb: number;
  /** Interface. */
  vUi: number;

  // ---- interface ----
  /** Size of the display. */
  hud: number;
  /** Names of other players. */
  names: boolean;
  /** The chat with other players. */
  chat: boolean;
  /** Numbers of damage. */
  nums: boolean;
  /** Markers in the world. */
  marks: boolean;
  /** Arrows that lead to the goal: 0 never, 1 now and then, 2 always. */
  arrows: number;
  compass: boolean;
  /** The small map in the corner. */
  minimap: boolean;
  tips: boolean;
  /** Colours for colour blindness. */
  cb: boolean;
  /** Reduced motion. */
  calm: boolean;
}

/** Values of a new player. */
export const DEFAULT_SETTINGS: Settings = {
  quality: '',
  res: 1,
  auto: true,
  shadow: 1,
  grass: 1,
  hair: 1,
  dof: true,
  bloom: 1,
  light: 1,
  fps: 0,
  meter: false,
  dist: 1,
  fov: 1,
  height: 0,
  side: 0,
  soft: 0.5,
  follow: 0,
  shake: true,
  shakeK: 1,
  rush: 1,
  bank: 1,
  sens: 1,
  sensY: 1,
  sensT: 1,
  invert: false,
  invertX: false,
  keys: {},
  runLock: false,
  tap2: false,
  aidLand: true,
  aidFoe: true,
  buzz: true,
  sensP: 1,
  padDead: 0.15,
  padSwap: false,
  padLook: '',
  padKeys: {},
  pad: 1,
  padA: 1,
  lefty: false,
  vol: 0.7,
  vFx: 1,
  vWing: 1,
  vAmb: 1,
  vUi: 1,
  hud: 1,
  names: true,
  chat: true,
  nums: true,
  marks: true,
  arrows: 1,
  compass: true,
  minimap: true,
  tips: true,
  cb: false,
  calm: false,
};

/** Settings of each tab. Restoring the defaults resets one tab only. */
export const GROUPS = {
  view: ['quality', 'res', 'auto', 'shadow', 'grass', 'hair', 'dof', 'bloom', 'light', 'fps', 'meter'],
  camera: [
    'dist',
    'fov',
    'height',
    'side',
    'soft',
    'follow',
    'shake',
    'shakeK',
    'rush',
    'bank',
    'sens',
    'sensY',
    'sensT',
    'invert',
    'invertX',
  ],
  control: [
    'keys',
    'runLock',
    'tap2',
    'aidLand',
    'aidFoe',
    'buzz',
    'sensP',
    'padDead',
    'padSwap',
    'padLook',
    'padKeys',
    'pad',
    'padA',
    'lefty',
  ],
  sound: ['vol', 'vFx', 'vWing', 'vAmb', 'vUi'],
  hud: ['hud', 'names', 'chat', 'nums', 'marks', 'arrows', 'compass', 'minimap', 'tips', 'cb', 'calm'],
} as const satisfies Record<string, readonly (keyof Settings)[]>;

/**
 * The picture and the volume belong to the device, so they are the same for everybody. All other settings go with the
 * person, and with an account also to its other devices (see game/settings-sync.ts).
 */
const OF_DEVICE: ReadonlySet<string> = new Set([...GROUPS.view, 'vol']);
/** Until somebody has an own mix of the sounds, it is the one of this device. */
const MIX: ReadonlySet<string> = new Set(GROUPS.sound.filter((key) => key !== 'vol'));

type Range = readonly [min: number, max: number];

/** Distance of the camera: from right behind the bee to a comfortable overview. */
export const DIST: Range = [0.55, 1.9];
export const FOV: Range = [0.8, 1.25];

/** Limits of the sliders. */
export const RANGE: Partial<Record<keyof Settings, Range>> = {
  res: [0.5, 1],
  shadow: [0, 1],
  grass: [0.2, 1],
  hair: [0.2, 1],
  bloom: [0, 1.6],
  light: [0.7, 1.4],
  fps: [0, 240],
  dist: DIST,
  fov: FOV,
  height: [-1, 1],
  side: [-1, 1],
  soft: [0, 1],
  follow: [0, 1],
  shakeK: [0, 1.5],
  rush: [0, 1.5],
  bank: [0, 1.5],
  sens: [0.3, 2.5],
  sensY: [0.4, 1.6],
  sensT: [0.4, 2],
  sensP: [0.4, 2],
  padDead: [0.05, 0.4],
  pad: [0.8, 1.35],
  padA: [0.35, 1],
  vol: [0, 1],
  vFx: [0, 1],
  vWing: [0, 1],
  vAmb: [0, 1],
  vUi: [0, 1],
  hud: [0.8, 1.35],
  arrows: [0, 2],
};

/** Settings of which only these values exist. */
const CHOICES: Partial<Record<keyof Settings, readonly unknown[]>> = {
  quality: ['', 'high', 'mid', 'low'],
  padLook: ['', ...PAD_KINDS],
};
/** Longer key codes do not exist. */
const MAX_KEY_CODE_LENGTH = 24;

function cleanNumber(key: keyof Settings, value: number): number {
  const range = RANGE[key];
  return range ? Math.min(range[1], Math.max(range[0], value)) : value;
}

function cleanKeys(value: object): Record<string, string> {
  if (Array.isArray(value)) return {};
  const isKeyCode = (code: unknown) => typeof code === 'string' && code.length < MAX_KEY_CODE_LENGTH;
  return Object.fromEntries(Object.entries(value).filter(([, code]) => isKeyCode(code)));
}

/** Drops broken or outdated values of the storage: every setting must have its own type and be within its limits. */
export function clean(input: unknown): Partial<Settings> {
  const stored = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const value = stored[key];
    if (typeof value !== typeof DEFAULT_SETTINGS[key] || value === null) continue;
    if (typeof value === 'number') {
      if (Number.isFinite(value)) result[key] = cleanNumber(key, value);
    } else if (key === 'keys') {
      result[key] = cleanKeys(value as object);
    } else if (key === 'padKeys') {
      result[key] = cleanPadKeys(value);
    } else if (CHOICES[key]?.includes(value) ?? true) {
      result[key] = value;
    }
  }
  return result as Partial<Settings>;
}

/** Version of the camera's base distance. A new one gives an old choice of distance another meaning, so that is dropped once. */
const CAMERA_VERSION = '2';

/** The record of the device also holds what the first person has chosen. The others have a record of their own. */
const DEVICE_RECORD = 'settings';
const OWN_RECORD = 'own';

function readRecord(key: string): Partial<Settings> {
  try {
    return clean(JSON.parse(load(key) || '{}'));
  } catch {
    return {};
  }
}

const settingsOfDevice = (all: Partial<Settings>): Partial<Settings> =>
  Object.fromEntries(Object.entries(all).filter(([key]) => OF_DEVICE.has(key)));
const settingsOfPerson = (all: Partial<Settings>): Partial<Settings> =>
  Object.fromEntries(Object.entries(all).filter(([key]) => !OF_DEVICE.has(key)));

const DEV_SERVER_PORT = '5173';
/** During development the sound starts muted. Turning it on is remembered separately. */
const IS_DEVELOPMENT =
  !!(import.meta as { env?: { DEV?: boolean } }).env?.DEV ||
  (typeof location !== 'undefined' && location.port === DEV_SERVER_PORT);

function loadForDevice(record = readRecord(DEVICE_RECORD)): Partial<Settings> {
  const stored = settingsOfDevice(record);
  return IS_DEVELOPMENT ? { ...stored, vol: Number(load('vol.dev') || 0) } : stored;
}

function loadForPerson(): Partial<Settings> {
  const stored = settingsOfPerson(readRecord(DEVICE_RECORD));
  if (personInUse() !== FIRST_PERSON) {
    const mix = Object.fromEntries(Object.entries(stored).filter(([key]) => MIX.has(key)));
    return { ...mix, ...settingsOfPerson(readRecord(OWN_RECORD)) };
  }
  if (load('cam') !== CAMERA_VERSION) {
    delete stored.dist;
    save('cam', CAMERA_VERSION);
  }
  return stored;
}

/** The current settings. Change them with `change`. */
export const settings: Settings = { ...DEFAULT_SETTINGS, ...loadForDevice(), ...loadForPerson() };

const listeners: (() => void)[] = [];

function tellListeners() {
  for (const listener of listeners) listener();
}

/** Calls the listener now and after every change. */
export const onSettings = (listener: () => void) => {
  listeners.push(listener);
  listener();
};

/** Hears which settings the player has just changed. */
let onChange: (names: string[]) => void = () => {};
export const watchChanges = (watcher: typeof onChange) => {
  onChange = watcher;
};

export function change(changes: Partial<Settings>) {
  Object.assign(settings, changes);
  onChange(Object.keys(settingsOfPerson(changes)));
  if (IS_DEVELOPMENT && changes.vol !== undefined) save('vol.dev', String(changes.vol));
  saveSettings(changes);
  tellListeners();
}

function saveSettings(changes: Partial<Settings>) {
  if (personInUse() === FIRST_PERSON) {
    save(DEVICE_RECORD, JSON.stringify(settings));
    return;
  }
  save(OWN_RECORD, JSON.stringify(settingsOfPerson(settings)));
  const shared = settingsOfDevice(changes);
  if (Object.keys(shared).length) save(DEVICE_RECORD, JSON.stringify({ ...readRecord(DEVICE_RECORD), ...shared }));
}

const ownDefaults = () => settingsOfPerson({ ...DEFAULT_SETTINGS, keys: {}, padKeys: {} });

/** Somebody else plays from now on. */
export function loadSettingsOfPerson() {
  Object.assign(settings, ownDefaults(), loadForPerson());
  tellListeners();
}

const isUsual = (key: string, value: unknown) =>
  JSON.stringify(value) === JSON.stringify(DEFAULT_SETTINGS[key as keyof Settings]);

/** What the person in use has set in another way than it comes. */
export const ownChoices = (): Partial<Settings> =>
  Object.fromEntries(Object.entries(settingsOfPerson(settings)).filter(([key, value]) => !isUsual(key, value)));

/** From now on the person in use has these choices, and everything else as it comes. */
export function takeChoices(choices: Partial<Settings>) {
  Object.assign(settings, ownDefaults(), settingsOfPerson(choices));
  saveSettings({});
  tellListeners();
}

onSavedElsewhere(DEVICE_RECORD, () => {
  Object.assign(settings, loadForDevice());
  tellListeners();
});

function defaultOf(key: keyof Settings): Settings[keyof Settings] {
  // A new object, so that the defaults are never changed.
  if (key === 'keys' || key === 'padKeys') return {};
  if (key === 'vol' && IS_DEVELOPMENT) return 0;
  return DEFAULT_SETTINGS[key];
}

/** Restores the defaults of one tab. */
export function reset(group: keyof typeof GROUPS) {
  change(Object.fromEntries(GROUPS[group].map((key) => [key, defaultOf(key)])) as Partial<Settings>);
}

/** Reduced motion: the choice of the player or of the system. */
export const calm = () => settings.calm || matchMedia('(prefers-reduced-motion:reduce)').matches;
