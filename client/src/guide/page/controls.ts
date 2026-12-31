// The table of keys and the annotated picture of the screen.
import { type Action, DEFAULTS } from '../../game/keys.ts';
import type { MessageKey } from '../../i18n/types.ts';
import { icon, image, table } from './html.ts';
import { ACTION_ICON } from './key-caps.ts';
import type { Text } from './text.ts';

const NOT_ON_GAMEPAD = '–';

interface Control {
  readonly actions: readonly Action[];
  readonly name: MessageKey;
  readonly gamepad: string;
}

const controlList = ({ g }: Text): Control[] => [
  { actions: ['fwd', 'left', 'back', 'right'], name: 'controls.move', gamepad: g('controls.leftStick') },
  { actions: ['up'], name: 'controls.up', gamepad: 'A' },
  { actions: ['down'], name: 'controls.down', gamepad: 'B' },
  { actions: ['sprint'], name: 'controls.sprint', gamepad: 'RB' },
  { actions: ['dash'], name: 'controls.dash', gamepad: 'LB' },
  { actions: ['use'], name: 'controls.use', gamepad: 'X' },
  { actions: ['attack'], name: 'controls.attack', gamepad: 'RT' },
  { actions: ['guard'], name: 'controls.guard', gamepad: 'LT' },
  { actions: ['warm'], name: 'controls.warm', gamepad: g('controls.dpadDown') },
  { actions: ['dance'], name: 'controls.dance', gamepad: 'Y' },
  { actions: ['vision'], name: 'controls.vision', gamepad: NOT_ON_GAMEPAD },
  { actions: ['wheel'], name: 'controls.wheel', gamepad: NOT_ON_GAMEPAD },
  { actions: ['map'], name: 'controls.map', gamepad: NOT_ON_GAMEPAD },
  { actions: ['colony'], name: 'controls.colony', gamepad: NOT_ON_GAMEPAD },
  { actions: ['party'], name: 'controls.party', gamepad: NOT_ON_GAMEPAD },
  { actions: ['surge'], name: 'controls.surge', gamepad: NOT_ON_GAMEPAD },
  { actions: ['chat'], name: 'controls.chat', gamepad: NOT_ON_GAMEPAD },
  { actions: ['skip'], name: 'controls.skip', gamepad: NOT_ON_GAMEPAD },
  { actions: ['give'], name: 'controls.giveUp', gamepad: NOT_ON_GAMEPAD },
  { actions: ['pause'], name: 'controls.pause', gamepad: NOT_ON_GAMEPAD },
];

function keyboardCell({ actions }: Control, { g, keyName }: Text): string {
  const keys = actions.map((action) => `<kbd>${keyName(DEFAULTS[action][0]!)}</kbd>`).join('');
  const [first, second] = DEFAULTS[actions[0]!].map(keyName);
  const hasAlternative = actions.length === 1 && second && second !== first;
  return hasAlternative ? `${keys} ${g('controls.or')} <kbd>${second}</kbd>` : keys;
}

function touchCell({ actions: [action] }: Control, { g }: Text): string {
  if (action === 'fwd') return g('controls.leftThumb');
  const symbol = action === 'pause' ? 'pause' : ACTION_ICON[action!];
  return symbol ? `<i class="tk on">${icon(symbol)}</i>` : g('controls.onScreen');
}

export function controlTable(text: Text): string {
  const { g, t } = text;
  const columns = [g('controls.action'), g('controls.keyboard'), g('controls.touch'), g('controls.gamepad')];
  const rows = controlList(text).map((control) => [
    t(control.name),
    keyboardCell(control, text),
    touchCell(control, text),
    control.gamepad,
  ]);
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
    { x: 58, y: 82, name: g('screen.marker'), description: g('screen.markerNote') },
    { x: 58.8, y: 95, name: g('screen.prompt'), description: g('screen.promptNote') },
  ];
  const numbers = labels.map(({ x, y }, index) => `<b style="left:${x}%;top:${y}%">${index + 1}</b>`).join('');
  const legend = labels.map(({ name, description }) => `<li><b>${name}</b> ${description}</li>`).join('');
  const picture = image(`hud-${language}`, g('screen.alt'), 1600, 900);
  return `<figure class="hud wide"><div class="shot">${picture}${numbers}</div><ol>${legend}</ol></figure>`;
}
