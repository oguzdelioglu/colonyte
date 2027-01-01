// The gamepad in the settings: what is connected, how its buttons look, its sticks, and what its buttons do.
import { bindPad, buttonFor, PAD_WORK } from '../../game/pad-keys.ts';
import type { PadKind } from '../../game/pad-kinds.ts';
import { PAD_BUTTONS, PAUSE_BUTTON, type PadButton } from '../../game/pad-maps.ts';
import { type PadInfo, pads } from '../../game/pads.ts';
import { type MessageKey, t } from '../../i18n/index.ts';
import { createElement, icon, padCap, rich, setText } from '../dom.ts';
import { padGlyph } from '../pad-glyphs.ts';
import { change, settings } from '../store.ts';
import { padWorkText } from './action-names.ts';
import { padSetUpSheet } from './pad-set-up.ts';
import { choiceRow, subheading, toggleRow } from './setting-rows.ts';
import { paragraph } from './sheet.ts';
import { startWaiting, waitingIsOver } from './waiting.ts';

const LOOKS: readonly (readonly [PadKind, MessageKey])[] = [
  ['xbox', 'pad.lookLetters'],
  ['playstation', 'pad.lookShapes'],
  ['switch', 'pad.lookLettersTurned'],
  ['generic', 'pad.lookPlaces'],
];
/** The list looks for new gamepads this often. */
const LIST_INTERVAL_MS = 400;
/** The button that keeps its work. */
const isMovable = (button: PadButton) => button !== PAUSE_BUTTON;

function padNote({ isActive, needsSetUp }: PadInfo): string {
  if (needsSetUp) return t('pad.isUnknown');
  return isActive ? t('pad.inUse') : '';
}

/** The connected gamepads. Others may come and go while the window is open. */
function createList(): HTMLElement {
  const list = createElement('ul', 'pads');
  let shown = '';
  const draw = () => {
    const content = JSON.stringify(pads.list);
    if (content === shown) return;
    shown = content;
    list.replaceChildren(
      ...pads.list.map((pad) =>
        createElement(
          'li',
          pad.isActive ? 'on' : '',
          {},
          icon('gamepad'),
          createElement('span', '', {}, pad.name, createElement('small', '', {}, padNote(pad))),
        ),
      ),
    );
  };
  draw();
  const timer = setInterval(() => (list.isConnected ? draw() : clearInterval(timer)), LIST_INTERVAL_MS);
  return list;
}

/** How the buttons look in all texts: as on the pad in use, or as the player wants. */
function createLook(onChange: () => void): HTMLElement {
  const picture = (kind: PadKind) => {
    const label = createElement('span', 'looks');
    label.innerHTML = padGlyph('south', kind) + padGlyph('east', kind);
    return label;
  };
  return choiceRow(
    'pad.look',
    settings.padLook,
    [['', t('pad.lookAuto')], ...LOOKS.map(([kind, name]) => [kind, t(name), picture(kind)] as const)],
    (padLook) => {
      change({ padLook });
      onChange();
    },
  );
}

/** The list of buttons: a press on a row, then on the new button. The two change places. */
function createBinder() {
  const list = createElement('div', 'binds');

  const createRow = (usual: PadButton) => {
    const button = buttonFor(usual);
    const name = padWorkText(PAD_WORK[usual]);
    const key: HTMLButtonElement = createElement('button', `bind pad-bind${button === usual ? '' : ' own'}`, {
      type: 'button',
      'data-key': usual,
      'aria-label': `${name}: ${t(`padPlaces.${button}`)}`,
      onclick: () => waitForButton(usual, key),
    });
    key.innerHTML = padCap(button);
    return createElement('div', '', {}, createElement('span', '', {}, name), key);
  };

  const draw = () => list.replaceChildren(...PAD_BUTTONS.filter(isMovable).map(createRow));

  const waitForButton = (usual: PadButton, key: HTMLButtonElement) => {
    const finish = () => {
      pads.capture = null;
      waitingIsOver();
      draw();
    };
    startWaiting(finish);
    key.classList.add('wait');
    setText(key, t('pad.waiting'));
    pads.capture = (button) => {
      if (isMovable(button)) bindPad(usual, button);
      finish();
    };
  };

  draw();
  return { list, draw };
}

/** Creates the rows. `sliders`: speed of looking around and dead zone. */
export function createPadRows(sliders: HTMLElement[], onSetUpClosed: () => void): HTMLElement[] {
  if (!pads.list.length) return [subheading('pad.heading'), paragraph('pad.none')];
  const note = createElement('p');
  const binder = createBinder();
  const explain = () => {
    note.innerHTML = rich(t('pad.buttonsNote'));
  };
  explain();
  const look = createLook(() => {
    binder.draw();
    explain();
  });
  const setUp = createElement(
    'button',
    'btn',
    { type: 'button', onclick: () => padSetUpSheet(onSetUpClosed) },
    icon('gamepad'),
    t('pad.setUp'),
  );
  return [
    subheading('pad.heading'),
    createList(),
    ...sliders,
    toggleRow('pad.swapSticks', 'padSwap', 'pad.swapSticksNote'),
    look,
    subheading('pad.buttonsHeading'),
    note,
    binder.list,
    createElement('div', 'set-up', {}, createElement('small', '', {}, t('pad.setUpNote')), setUp),
  ];
}
