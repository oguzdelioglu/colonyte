// The keys: every action has one main key, which the player can change, and maybe some spare ones.
// The key names in the texts and on the screen come from here as well.
import { Button } from '../../../shared/constants.ts';
import { t } from '../i18n/index.ts';
import { change, settings } from '../ui/store.ts';

export type Action =
  | 'fwd'
  | 'back'
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'sprint'
  | 'dash'
  | 'use'
  | 'attack'
  | 'guard'
  | 'warm'
  | 'dance'
  | 'vision'
  | 'wheel'
  | 'skip'
  | 'map'
  | 'colony'
  | 'party'
  | 'together'
  | 'chat'
  | 'give'
  | 'surge'
  | 'pause';

/** The first key is the main one, the others are spares. The mouse buttons are Mouse0, Mouse1 and Mouse2. */
export const DEFAULTS: Record<Action, readonly string[]> = {
  fwd: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['Space'],
  down: ['KeyC', 'ControlLeft'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  dash: ['KeyV', 'Mouse1'],
  use: ['KeyE'],
  attack: ['Mouse0'],
  guard: ['KeyF', 'Mouse2'],
  warm: ['KeyR'],
  dance: ['KeyG'],
  vision: ['KeyQ'],
  wheel: ['KeyT'],
  skip: ['KeyN'],
  map: ['KeyM'],
  colony: ['Tab'],
  party: ['KeyY'],
  together: ['KeyJ'],
  chat: ['Enter', 'NumpadEnter'],
  give: ['KeyX'],
  surge: ['KeyB'],
  pause: ['KeyP', 'Escape'],
};
export const ACTIONS = Object.keys(DEFAULTS) as Action[];

/** Button bits, sent to the server, of the actions that last as long as the key is held. */
export const ACTION_BUTTONS: Partial<Record<Action, number>> = {
  up: Button.up,
  down: Button.down,
  sprint: Button.sprint,
  dash: Button.dash,
  use: Button.use,
  attack: Button.attack,
  guard: Button.guard,
  warm: Button.warm,
  dance: Button.dance,
};

/** Keys that cannot be given to an action: pause, and the digits for signals and choices. */
const RESERVED_KEYS = /^(Escape|Digit[1-6]|F\d+|Meta.*|ContextMenu)$/;

export const primary = (action: Action): string => settings.keys[action] ?? DEFAULTS[action][0]!;

// ---- which key does what ----

let actionByKey = new Map<string, Action>();
/** The changed keys for which the table was built. */
let tableSource = '';

function keyTable() {
  const source = JSON.stringify(settings.keys);
  if (source === tableSource) return actionByKey;
  tableSource = source;
  actionByKey = new Map();
  for (const action of ACTIONS) actionByKey.set(primary(action), action);
  for (const action of ACTIONS) {
    for (const spare of DEFAULTS[action].slice(1)) if (!actionByKey.has(spare)) actionByKey.set(spare, action);
  }
  return actionByKey;
}

/** What a key does. */
export const actionOf = (code: string): Action | undefined => keyTable().get(code);

/** Gives a key to an action. When another action has that key, the two actions swap keys. */
export function bind(action: Action, code: string): boolean {
  if (RESERVED_KEYS.test(code)) return false;
  const previousKey = primary(action);
  const keys = { ...settings.keys };
  const otherAction = ACTIONS.find((other) => other !== action && primary(other) === code);
  if (otherAction) keys[otherAction] = previousKey;
  keys[action] = code;
  for (const other of ACTIONS) if (keys[other] === DEFAULTS[other][0]) delete keys[other];
  change({ keys });
  return true;
}

// ---- names of the keys ----

interface KeyboardLayout {
  get(code: string): string | undefined;
}
/** Only some browsers know what is printed on the keys. */
let layout: KeyboardLayout | null = null;
const { keyboard } = navigator as { keyboard?: { getLayoutMap?: () => Promise<KeyboardLayout> } };
void keyboard
  ?.getLayoutMap?.()
  .then((map) => {
    layout = map;
  })
  .catch(() => {});

const KEY_NAMES: Record<string, string> = {
  Space: 'Space',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'Ctrl',
  AltLeft: 'Alt',
  AltRight: 'Alt',
  Tab: 'Tab',
  Enter: 'Enter',
  Backspace: '⌫',
  CapsLock: 'Caps',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Escape: 'Esc',
};
const MOUSE_BUTTON_NAMES = ['controls.leftClick', 'controls.middleClick', 'controls.rightClick'] as const;

function mouseButtonName(code: string): string {
  const button = Number(code[5]);
  const name = MOUSE_BUTTON_NAMES[button];
  return name ? t(name) : `M${button + 1}`;
}

/** What is printed on the key. */
export function keyName(code: string): string {
  if (code.startsWith('Mouse')) return mouseButtonName(code);
  return (
    KEY_NAMES[code] ??
    layout?.get(code)?.toLocaleUpperCase('en') ??
    code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ')
  );
}
