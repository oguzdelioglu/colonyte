// The table of keys and the annotated picture of the screen.
import { type Action, DEFAULTS } from '../../game/keys.ts';
import { type PadAction, padKeyOf } from '../../game/pad-keys.ts';
import type { MessageKey } from '../../i18n/types.ts';
import { icon, image, table } from './html.ts';
import { ACTION_ICON, padButton } from './key-caps.ts';
import type { Text } from './text.ts';

/** The actions with a key of their own. */
const ACTIONS: readonly (readonly [Action, MessageKey])[] = [
  ['up', 'controls.up'],
  ['down', 'controls.down'],
  ['sprint', 'controls.sprint'],
  ['dash', 'controls.dash'],
  ['use', 'controls.use'],
  ['attack', 'controls.attack'],
  ['guard', 'controls.guard'],
  ['warm', 'controls.warm'],
  ['dance', 'controls.dance'],
  ['vision', 'controls.vision'],
  ['wheel', 'controls.wheel'],
  ['surge', 'controls.surge'],
  ['skip', 'controls.skip'],
  ['map', 'controls.map'],
  ['colony', 'controls.colony'],
  ['party', 'controls.party'],
  ['together', 'controls.together'],
  ['chat', 'controls.chat'],
  ['pause', 'controls.pause'],
];
/** A second button of the gamepad for the same work. */
const SECOND_BUTTON: Partial<Record<Action, PadAction>> = { sprint: 'run' };

const keyOf = (action: Action, { keyName }: Text) => `<kbd>${keyName(DEFAULTS[action][0]!)}</kbd>`;

function keyboardCell(action: Action, text: Text): string {
  const [first, second] = DEFAULTS[action].map(text.keyName);
  const key = keyOf(action, text);
  return second && second !== first ? `${key} ${text.g('controls.or')} <kbd>${second}</kbd>` : key;
}

function touchCell(action: Action, { g }: Text): string {
  const symbol = action === 'pause' ? 'pause' : ACTION_ICON[action];
  return symbol ? `<i class="tk on">${icon(symbol)}</i>` : g('controls.onScreen');
}

function padCell(action: PadAction, { g }: Text): string {
  const key = padKeyOf(action);
  if (!key) return g('controls.inPause');
  const picture = padButton(action, key.button, key.isHeld);
  return key.isHeld ? `${picture} ${g('controls.hold')}` : picture;
}

export function controlTable(text: Text): string {
  const { g, t } = text;
  const columns = [g('controls.action'), g('controls.keyboard'), g('controls.touch'), g('controls.gamepad')];
  const directions = (['fwd', 'left', 'back', 'right'] as const).map((action) => keyOf(action, text)).join('');
  const actionRow = ([action, name]: (typeof ACTIONS)[number]) => {
    const second = SECOND_BUTTON[action];
    const buttons = [padCell(action, text), ...(second ? [padCell(second, text)] : [])];
    return [t(name), keyboardCell(action, text), touchCell(action, text), buttons.join(` ${g('controls.or')} `)];
  };
  const giveUp = `${padButton('give', 'east', true)} ${g('controls.hold')}`;
  const rows = [
    [t('controls.move'), directions, g('controls.leftThumb'), padButton('wasd', 'leftStick')],
    [t('controls.look'), t('controls.mouse'), g('controls.rightThumb'), padButton('look', 'rightStick')],
    ...ACTIONS.map(actionRow),
    [t('controls.zoom'), t('controls.scroll'), g('controls.twoFingers'), padCell('distance', text)],
    [t('controls.giveUp'), keyOf('give', text), g('controls.onScreen'), giveUp],
  ];
  return table(columns, rows, 'keys');
}

/** The game screen with numbered labels. Positions are percentages of the picture. */
export function screenTour({ g, t, language }: Text): string {
  const labels: { x: number; y: number; name: string; description: string }[] = [
    { x: 22.2, y: 9, name: g('screen.card'), description: g('screen.cardNote') },
    { x: 66, y: 3.2, name: t('settings.compass'), description: g('screen.compassNote') },
    { x: 86.6, y: 5, name: g('screen.colony'), description: g('screen.colonyNote') },
    { x: 88.4, y: 19, name: t('settings.minimap'), description: g('screen.mapNote') },
    { x: 13, y: 91, name: g('screen.gauges'), description: g('screen.gaugesNote') },
    { x: 19.8, y: 91, name: g('screen.dash'), description: g('screen.dashNote') },
    { x: 55.2, y: 75.2, name: g('screen.marker'), description: g('screen.markerNote') },
    { x: 57.4, y: 94.5, name: g('screen.prompt'), description: g('screen.promptNote') },
  ];
  const numbers = labels.map(({ x, y }, index) => `<b style="left:${x}%;top:${y}%">${index + 1}</b>`).join('');
  const legend = labels.map(({ name, description }) => `<li><b>${name}</b> ${description}</li>`).join('');
  const picture = image(`hud-${language}`, g('screen.alt'), 1600, 900);
  return `<figure class="hud wide"><div class="shot">${picture}${numbers}</div><ol>${legend}</ol></figure>`;
}
