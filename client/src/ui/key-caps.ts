// Turns placeholders such as {use} into key caps. A cap holds the player's key, the symbol of the touch button and the
// button of the gamepad; the styles show the one of the device in use. So every text is right the moment the player
// takes another device, without being built again.
import { type Action, keyName, primary } from '../game/keys.ts';
import { type PadAction, padKeyOf } from '../game/pad-keys.ts';
import { pads } from '../game/pads.ts';
import { type MessageKey, t } from '../i18n/index.ts';
import { type IconName, svg } from './icons.ts';
import { type PadSymbol, padGlyph } from './pad-glyphs.ts';
import { settings } from './store.ts';

/** What a button or a stick is for, where that depends on the pad or on the settings. */
type PadRole = 'select' | 'back' | 'move' | 'moveUp' | 'look';

interface KeyCap {
  /** The key and the button of this action. */
  action?: Action;
  /** A fixed key instead, by its code or by its name in the language of the player. */
  key?: { code: string } | { name: MessageKey } | 'movement';
  /** Symbol of the touch button. Without one a touch screen shows nothing. */
  icon?: IconName;
  /** Fixed on a gamepad. null: a gamepad has no button for it. */
  pad?: PadSymbol | PadRole | null;
  /** The button of the gamepad has to be held. */
  isHeld?: boolean;
  /** On a gamepad the button of this action comes first. */
  after?: PadAction;
}

const CAPS = {
  use: { action: 'use', icon: 'use' },
  up: { action: 'up', icon: 'up' },
  down: { action: 'down', icon: 'down' },
  attack: { action: 'attack', icon: 'sting' },
  guard: { action: 'guard', icon: 'guard' },
  warm: { action: 'warm', icon: 'warm' },
  dance: { action: 'dance', icon: 'dance' },
  dash: { action: 'dash', icon: 'dash' },
  vision: { action: 'vision', icon: 'eye' },
  wheel: { action: 'wheel', icon: 'wheel' },
  sprint: { action: 'sprint', icon: 'sprint' },
  fwd: { action: 'fwd', icon: 'up', pad: 'moveUp' },
  wasd: { key: 'movement', icon: 'up', pad: 'move' },
  look: { key: { name: 'controls.mouse' }, icon: 'eye', pad: 'look' },
  scroll: { key: { name: 'controls.scroll' }, pad: 'look' },
  map: { action: 'map', icon: 'map' },
  tab: { action: 'colony', icon: 'queen' },
  party: { action: 'party', icon: 'friend', pad: null },
  /** With a gamepad it is the middle of the signal wheel. */
  together: { action: 'together', icon: 'duo', pad: 'select', after: 'wheel' },
  surge: { action: 'surge', icon: 'surge' },
  chat: { action: 'chat', icon: 'chat', pad: null },
  skip: { action: 'skip', icon: 'skip' },
  pause: { action: 'pause', key: { code: 'Escape' }, icon: 'pause' },
  // ---- answers ----
  accept: { action: 'party', icon: 'friend', pad: 'dpadRight' },
  decline: { action: 'give', icon: 'down', pad: 'dpadLeft' },
  choice1: { key: { code: 'Digit1' }, pad: 'dpadLeft' },
  choice2: { key: { code: 'Digit2' }, pad: 'dpadUp' },
  choice3: { key: { code: 'Digit3' }, pad: 'dpadRight' },
  // the boards of the league: with a gamepad the first button goes back, the last one goes on
  board1: { key: { code: 'Digit1' }, pad: 'l1' },
  board2: { key: { code: 'Digit2' }, pad: null },
  board3: { key: { code: 'Digit3' }, pad: null },
  board4: { key: { code: 'Digit4' }, pad: 'r1' },
  // ---- wounded ----
  help: { action: 'use', pad: 'west' },
  give: { action: 'give', pad: 'east', isHeld: true },
  // ---- windows ----
  continue: { key: { code: 'Enter' }, pad: 'select' },
  close: { key: { code: 'Escape' }, pad: 'back' },
  /** The league over the picture: the key that opened it closes it. */
  closeBoard: { action: 'colony', pad: 'back' },
} as const satisfies Record<string, KeyCap>;
export type CapName = keyof typeof CAPS;

const MOVEMENT = ['fwd', 'left', 'back', 'right'] as const;
const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
/** Longer names need more room. */
const MAX_SHORT_NAME = 2;

/** Text as markup. */
export const escapeHtml = (value: string) => value.replace(/[&<>"]/g, (character) => ENTITIES[character]!);

/** The movement keys written side by side: WASD. */
export const moveKeys = () => MOVEMENT.map((action) => keyName(primary(action))).join('');

/** The button that chooses in windows. Nintendo has its A on the right, all others have it at the bottom. */
export const selectButton = () => (pads.kind === 'switch' ? 'east' : 'south');
export const backButton = () => (pads.kind === 'switch' ? 'south' : 'east');

function keyLabel({ action, key }: KeyCap): string {
  if (key === 'movement') return moveKeys();
  if (key && 'code' in key) return keyName(key.code);
  if (key) return t(key.name);
  return action ? keyName(primary(action)) : '';
}

function keyMarkup(cap: KeyCap): string {
  const label = keyLabel(cap);
  return label && `<kbd${label.length > MAX_SHORT_NAME ? ' class="long"' : ''}>${escapeHtml(label)}</kbd>`;
}

/** The picture of a button of the gamepad, the way the pad of the player looks. */
export const padCap = (symbol: PadSymbol, isHeld = false) => padGlyph(symbol, pads.kind, isHeld);

const ROLES: Record<PadRole, () => PadSymbol> = {
  select: selectButton,
  back: backButton,
  move: () => (settings.padSwap ? 'rightStick' : 'leftStick'),
  moveUp: () => (settings.padSwap ? 'rightStickUp' : 'leftStickUp'),
  look: () => (settings.padSwap ? 'leftStick' : 'rightStick'),
};
const isRole = (pad: PadSymbol | PadRole): pad is PadRole => Object.hasOwn(ROLES, pad);

/** The button of the gamepad that does this work, or '' when there is none. */
export function padActionCap(action: PadAction): string {
  const key = padKeyOf(action);
  return key ? padCap(key.button, key.isHeld) : '';
}

function padMarkup({ action, pad, isHeld, after }: KeyCap): string {
  if (pad === null) return '';
  if (pad) return (after ? padActionCap(after) : '') + padCap(isRole(pad) ? ROLES[pad]() : pad, isHeld);
  return action ? padActionCap(action) : '';
}

const isCapName = (name: string): name is CapName => Object.hasOwn(CAPS, name);

/** The button of the gamepad for a name from a text, or '' when there is none. */
export const padCapOf = (name: string) => (isCapName(name) ? padMarkup(CAPS[name]) : padActionCap(name as PadAction));

/** Markup of a key cap, or '' for an unknown name. */
export const keycap = (name: string): string => {
  if (!isCapName(name)) return '';
  const cap: KeyCap = CAPS[name];
  const touch = cap.icon ? `<i class="tk">${svg(cap.icon)}</i>` : '';
  return `<k-cap class="cap">${keyMarkup(cap)}${touch}${padMarkup(cap)}</k-cap>`;
};

/** Markup of a text whose placeholders are names of keys. A full stop or comma stays on the line of its cap. */
export const rich = (value: string) =>
  escapeHtml(value).replace(/\{(\w+)\}([.,:;!?)]*)/g, (placeholder, name, mark) => {
    const cap = keycap(name);
    if (!cap) return placeholder;
    return mark ? `<k-join>${cap}${mark}</k-join>` : cap;
  });
