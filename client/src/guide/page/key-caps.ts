// Keys as the guide shows them: a key cap with a keyboard, the icon of the button on a touch screen. Inside of the game
// and with a gamepad, ui/panels/guide-sheet.ts puts the buttons of the player's own gamepad in their place.
import type { Action } from '../../game/keys.ts';
import type { IconName } from '../../ui/dom.ts';
import { type PadSymbol, padGlyph } from '../../ui/pad-glyphs.ts';
import { icon } from './html.ts';

export const MOVE_KEYS = 'WASD';

const KEY_LABELS: Readonly<Record<string, string>> = {
  Space: 'Space',
  ShiftLeft: 'Shift',
  ShiftRight: 'Shift',
  ControlLeft: 'Ctrl',
  Tab: 'Tab',
  Enter: 'Enter',
  Escape: 'Esc',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

/** Icon of the touch button for each action that has one. */
export const ACTION_ICON: Partial<Record<Action, IconName>> = {
  use: 'use',
  up: 'up',
  down: 'down',
  attack: 'sting',
  guard: 'guard',
  warm: 'warm',
  dance: 'dance',
  dash: 'dash',
  vision: 'eye',
  wheel: 'wheel',
  sprint: 'sprint',
  map: 'map',
  colony: 'queen',
  skip: 'skip',
  chat: 'chat',
  surge: 'surge',
};

/** What is written on a key. `mouseButtons` holds the names of the left, middle and right button. */
export function keyLabel(code: string, mouseButtons: readonly string[]): string {
  if (code.startsWith('Mouse')) return mouseButtons[Number(code.slice('Mouse'.length))]!;
  return KEY_LABELS[code] ?? code.replace('Key', '');
}

/** `name`: what the key does, for the gamepad. */
export function keyCap(name: string, label: string, touchIcon?: IconName): string {
  const button = touchIcon ? `<i class="tk" role="img" aria-label="${label}">${icon(touchIcon)}</i>` : '';
  return `<span class="k" data-k="${name}"><kbd>${label}</kbd>${button}</span>`;
}

/** A button of the gamepad, labelled as on the most common ones. */
export const padButton = (name: string, symbol: PadSymbol, isHeld = false) =>
  `<span data-k="${name}">${padGlyph(symbol, 'xbox', isHeld)}</span>`;

/** Buttons that only a gamepad needs: choose and go back in menus. */
export const PAD_ONLY: Readonly<Record<string, PadSymbol>> = { continue: 'south', close: 'east' };
