// A short overview of the controls, with the keys the player has chosen.
import { ACTIONS, type Action, actionOf, DEFAULTS, keyName, primary } from '../../game/keys.ts';
import { type MessageKey, t } from '../../i18n/index.ts';
import { createElement, type IconName, icon, moveKeys, usesTouch } from '../dom.ts';
import { ACTION_NAMES } from './action-names.ts';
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
/** For these actions the second key is worth knowing, too. */
const WITH_SECOND_KEY = new Set<Action>(['dash', 'guard', 'pause']);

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

export function controlsSheet(onClose: () => void = () => {}) {
  const changeKeys = () => {
    selectSettingsTab('control');
    settingsSheet(onClose);
  };
  sheet(
    () => [
      heading('pause.controls'),
      ...(usesTouch() ? [paragraph('controls.touchMove'), paragraph('controls.touchZoom')] : []),
      createElement('dl', 'keys', {}, ...(usesTouch() ? touchRows() : keyboardRows())),
      divider(),
      actionButton('gear', 'settings.changeKeys', changeKeys),
      backButton(),
    ],
    onClose,
  );
}
