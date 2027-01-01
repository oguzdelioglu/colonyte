// The page of the settings for two players at one screen: who plays with what, who sits where, and the television.
import { addPlayer, canShareScreen, hasRoomBeside, isForTv, setForTv } from '../../couch/entrance.ts';
import { couch, isHalf, KEYBOARD, type Seat, type SeatDevice, seat } from '../../game/seat.ts';
import { t } from '../../i18n/index.ts';
import { createElement, icon } from '../dom.ts';
import { subheading, switchRow } from './setting-rows.ts';
import { actionButton, carefulButton, divider, paragraph } from './sheet.ts';

export const hasPlayerRows = () => !!couch || canShareScreen();

/** The half on the left comes first. */
function halves(): Seat[] {
  return couch?.isOnRight(1) ? [2, 1] : [1, 2];
}

/** The name of whoever plays there, or the side. */
const labelOf = (one: Seat, index: number) => couch?.playerOf(one)?.name ?? t(index ? 'couch.right' : 'couch.left');

/** A device, and a button for each of the two halves. */
function createDeviceRow({ index, name, seat: owner }: SeatDevice) {
  const isKeyboard = index === KEYBOARD;
  const title = isKeyboard ? t('couch.keyboard') : name;
  const buttons = halves().map((one, place) =>
    createElement(
      'button',
      '',
      {
        type: 'button',
        role: 'radio',
        'data-key': `d${index}-${one}`,
        'aria-checked': String(one === owner),
        onclick: () => couch?.assign(index, one),
      },
      labelOf(one, place),
    ),
  );
  return createElement(
    'div',
    'set device',
    {},
    icon(isKeyboard ? 'keys' : 'gamepad'),
    createElement('span', '', {}, title, owner ? null : createElement('small', '', {}, t('couch.untouched'))),
    createElement('div', 'seg', { role: 'radiogroup', 'aria-label': title }, ...buttons),
  );
}

function createSharedRows(): HTMLElement[] {
  const closeOther = () => couch?.close(seat === 1 ? 2 : 1);
  return [
    subheading('couch.devices'),
    ...(couch?.devices ?? []).map(createDeviceRow),
    createElement(
      'div',
      'two-buttons',
      {},
      actionButton('reset', 'couch.swap', () => couch?.swap()),
      carefulButton('couch.closeOther', 'couch.closeOtherSure', closeOther, 'btn'),
    ),
  ];
}

const createAloneRows = (): HTMLElement[] => [
  hasRoomBeside() ? actionButton('gamepad', 'couch.add', addPlayer) : paragraph('couch.tooNarrow'),
];

export const createPlayerRows = (): HTMLElement[] => [
  paragraph('couch.about'),
  ...(isHalf() ? createSharedRows() : createAloneRows()),
  divider(),
  switchRow('couch.tv', { isOn: isForTv, set: setForTv, note: 'couch.tvNote' }),
];
