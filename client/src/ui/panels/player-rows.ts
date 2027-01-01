// The page of the settings for two players at one screen: who plays with what, who sits where and hears what, and the
// television.
import { type Ear, testEar } from '../../audio/ears.ts';
import { addPlayer, canShareScreen, hasRoomBeside, isForTv, setForTv } from '../../couch/entrance.ts';
import { couch, earOf, isHalf, KEYBOARD, type Seat, type SeatDevice, seat } from '../../game/seat.ts';
import { t } from '../../i18n/index.ts';
import { createElement, icon } from '../dom.ts';
import { choiceRow, subheading, switchRow } from './setting-rows.ts';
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

/** Plays a short melody in one ear. It carries the name of whoever is heard there. */
function createEarButton(ear: Ear, label: 'couch.leftEar' | 'couch.rightEar') {
  const heard = halves().find((one) => earOf(one) === ear)!;
  const name = couch?.playerOf(heard)?.name ?? t('couch.player', { n: heard });
  const press = () => testEar(ear);
  return createElement('button', 'btn', { type: 'button', onclick: press }, icon('note'), t(label, { name }));
}

/** Everyone has an ear of their own, or both hear everything. */
function createSoundRows(): HTMLElement[] {
  if (!couch) return [];
  const isApart = couch.ears !== 'together';
  const choose = (ears: 'apart' | 'together') => {
    if (couch) couch.ears = ears;
  };
  const choice = choiceRow<'apart' | 'together'>(
    'couch.sound',
    isApart ? 'apart' : 'together',
    [
      ['apart', t('couch.earsApart')],
      ['together', t('couch.earsTogether')],
    ],
    choose,
  );
  if (!isApart) return [choice, paragraph('couch.earsTogetherNote')];
  const swapEars = () => {
    if (couch) couch.ears = couch.ears === 'apart' ? 'swapped' : 'apart';
  };
  return [
    choice,
    paragraph('couch.earsNote'),
    createElement('div', 'two-buttons', {}, createEarButton(-1, 'couch.leftEar'), createEarButton(1, 'couch.rightEar')),
    actionButton('reset', 'couch.swapEars', swapEars),
  ];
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
    ...createSoundRows(),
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
