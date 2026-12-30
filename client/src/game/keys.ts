// Tuş düzeni: her işin bir ana tuşu (ayarlardan değişir) ve varsa yedekleri. Göstergelerdeki tuş kutuları da buradan okur.
import { Btn } from '../../../shared/constants.ts';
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
  | 'colony'
  | 'give'
  | 'pause';
/** İlk sıradaki değiştirilebilir ana tuş, ötekiler yedektir. Fare düğmeleri Mouse0, Mouse1, Mouse2. */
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
  colony: ['Tab'],
  give: ['KeyX'],
  pause: ['KeyP', 'Escape'],
};
export const ACTIONS = Object.keys(DEFAULTS) as Action[];
/** Basılı tutulan işlerin ağ düğmeleri. */
export const BITS: Partial<Record<Action, number>> = {
  up: Btn.up,
  down: Btn.down,
  sprint: Btn.sprint,
  dash: Btn.dash,
  use: Btn.use,
  attack: Btn.attack,
  guard: Btn.guard,
  warm: Btn.warm,
  dance: Btn.dance,
};
/** Başka işe verilemeyen tuşlar: mola, işaret çarkı ve seçim rakamları. */
const FIXED = /^(Escape|Digit[1-6]|F\d+|Meta.*|ContextMenu)$/;
let table = new Map<string, Action>();
let mark = '';
export const primary = (a: Action): string => settings.keys[a] ?? DEFAULTS[a][0]!;
function build() {
  const s = JSON.stringify(settings.keys);
  if (s === mark) return table;
  mark = s;
  table = new Map();
  for (const a of ACTIONS) table.set(primary(a), a);
  for (const a of ACTIONS) for (const c of DEFAULTS[a].slice(1)) if (!table.has(c)) table.set(c, a);
  return table;
}
mark = '-';
/** Tuşun yaptığı iş. */
export const actionOf = (code: string): Action | undefined => build().get(code);
/** Tuşu işe bağlar. Tuş başka bir işteyse iki iş tuşlarını değiş tokuş eder. */
export function bind(a: Action, code: string): boolean {
  if (FIXED.test(code)) return false;
  const old = primary(a);
  const keys = { ...settings.keys };
  const other = ACTIONS.find((x) => x !== a && primary(x) === code);
  if (other) keys[other] = old;
  keys[a] = code;
  for (const k of ACTIONS) if (keys[k] === DEFAULTS[k][0]) delete keys[k];
  change({ keys });
  return true;
}
let layout: { get(c: string): string | undefined } | null = null;
void (navigator as { keyboard?: { getLayoutMap?: () => Promise<typeof layout> } }).keyboard
  ?.getLayoutMap?.()
  .then((m) => {
    layout = m;
  })
  .catch(() => {});
const NAMES: Record<string, string> = {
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
const MOUSE = ['controls.leftClick', 'controls.middleClick', 'controls.rightClick'] as const;
/** Tuşun klavyede yazan adı. */
export const keyName = (code: string): string =>
  (code.startsWith('Mouse')
    ? MOUSE[Number(code[5])]
      ? t(MOUSE[Number(code[5]) as 0])
      : `M${Number(code[5]) + 1}`
    : null) ??
  NAMES[code] ??
  layout?.get(code)?.toLocaleUpperCase('en') ??
  code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
