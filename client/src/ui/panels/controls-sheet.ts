// A short overview of the controls, with the keys the player has chosen.
import { ACTIONS, type Action, actionOf, DEFAULTS, keyName, primary } from '../../game/keys.ts';
import { buttonFor, PAD_WORK } from '../../game/pad-keys.ts';
import { PAD_BUTTONS, type PadButton } from '../../game/pad-maps.ts';
import type { Session } from '../../game/session.ts';
import { type MessageKey, t } from '../../i18n/index.ts';
import { createElement, type IconName, icon, keycap, moveKeys, padCap, usesPad, usesTouch } from '../dom.ts';
import { ACTION_NAMES, padWorkText } from './action-names.ts';
import { selectSettingsTab, settingsSheet } from './settings-sheet.ts';
import { actionButton, backButton, divider, heading, paragraph, sheet } from './sheet.ts';

const TOUCH_BUTTONS: [symbol: IconName, name: MessageKey][] = [
  ['use', 'controls.use'],
  ['up', 'controls.up'],
  ['down', 'controls.down'],
  ['sprint', 'controls.sprint'],
  ['dash', 'controls.dash'],
  ['sting', 'controls.attack'],
  ['guard', 'controls.guard'],
  ['warm', 'controls.warm'],
  ['dance', 'controls.dance'],
  ['eye', 'controls.vision'],
  ['wheel', 'controls.wheel'],
  ['hex', 'controls.colony'],
];
/** The first actions are the four directions, which share one line. */
const DIRECTIONS = 4;
/** With these buttons of the gamepad the player chooses a card. */
const CARD_BUTTONS: readonly PadButton[] = ['dpadLeft', 'dpadUp', 'dpadRight'];
/** For these actions the second key is worth knowing, too. */
const WITH_SECOND_KEY = new Set<Action>(['dash', 'guard', 'pause']);

/** Puts the rows into two columns. The styles use this where the window is wide enough. */
function inColumns(cells: HTMLElement[]): HTMLElement[] {
  const rows = cells.length / 2;
  const half = Math.ceil(rows / 2);
  for (const [index, cell] of cells.entries()) {
    const row = Math.floor(index / 2);
    cell.style.setProperty('--row', String((row % half) + 1));
    cell.style.setProperty('--col', String((row < half ? 1 : 3) + (index % 2)));
  }
  return cells;
}

/** Names of the keys of an action. A second key counts only while it is not used for something else. */
function keysOf(action: Action): string[] {
  const main = keyName(primary(action));
  if (action === 'wheel') return [main, '1–6'];
  if (!WITH_SECOND_KEY.has(action)) return [main];
  const others = DEFAULTS[action].slice(1).filter((code) => actionOf(code) === action);
  return [main, ...others.map((code) => keyName(code))];
}

const keyRow = (keys: string[], name: MessageKey) => [
  createElement('dt', '', {}, ...keys.map((key) => createElement('kbd', '', {}, key))),
  createElement('dd', '', {}, t(name)),
];

const keyboardRows = () => [
  ...keyRow([moveKeys()], 'controls.move'),
  ...keyRow([t('controls.mouse')], 'controls.look'),
  ...keyRow([t('controls.scroll')], 'controls.zoom'),
  ...ACTIONS.slice(DIRECTIONS).flatMap((action) => keyRow(keysOf(action), ACTION_NAMES[action])),
];

const touchRows = () =>
  TOUCH_BUTTONS.flatMap(([symbol, name]) => [
    createElement('dt', 'tk', {}, icon(symbol)),
    createElement('dd', '', {}, t(name)),
  ]);

function padRow(pictures: string, text: string): HTMLElement[] {
  const term = createElement('dt');
  term.innerHTML = pictures;
  return [term, createElement('dd', '', {}, text)];
}

const padRows = () => [
  ...padRow(keycap('wasd'), t('controls.move')),
  ...padRow(keycap('look'), t('controls.look')),
  ...PAD_BUTTONS.flatMap((usual) => padRow(padCap(buttonFor(usual)), padWorkText(PAD_WORK[usual]))),
  ...padRow(CARD_BUTTONS.map((button) => padCap(button)).join(''), t('controls.cards')),
];

function rowsOfDevice(): HTMLElement[] {
  if (usesPad()) return padRows();
  return usesTouch() ? touchRows() : keyboardRows();
}

export function controlsSheet(session: Session, onClose: () => void = () => {}) {
  const changeKeys = () => {
    selectSettingsTab('control');
    settingsSheet(session, onClose);
  };
  sheet(
    () => [
      heading('pause.controls'),
      ...(usesTouch() ? [paragraph('controls.touchMove'), paragraph('controls.touchZoom')] : []),
      createElement('dl', 'keys', {}, ...inColumns(rowsOfDevice())),
      divider(),
      actionButton('gear', usesPad() ? 'pad.changeButtons' : 'settings.changeKeys', changeKeys),
      backButton(),
    ],
    onClose,
    { className: 'controls-window', followsDevice: true },
  );
}
