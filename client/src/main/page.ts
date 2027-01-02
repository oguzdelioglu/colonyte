// The page around the game: parameters of the address, canvas, and the cover shown while something is loading.

import { type Device, deviceInUse, onDevice } from '../game/device.ts';
import { hasBand, isHalf, isOnRight, isTv, onSeat, topWindow } from '../game/seat.ts';
import { language, setLanguage, t } from '../i18n/index.ts';
import { isLanguage } from '../i18n/languages.ts';
import { createElement, setText, setVisible } from '../ui/dom.ts';
import { isChild, onPerson } from '../ui/people.ts';
import { load, onSavedElsewhere } from '../ui/storage.ts';

export const parameters = new URLSearchParams(location.search);
export const canvas = document.getElementById('c') as HTMLCanvasElement;
export const meterElement = createElement('div', 'fpsm', { 'aria-hidden': 'true' });
const veil = createElement('div', '', { id: 'veil' }, createElement('p'));

/** Lets the browser draw a frame before heavy work goes on. */
export const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

/** Covers the whole page, with an optional message. */
export function cover(isCovered: boolean, message = '') {
  setText(veil.firstElementChild as HTMLElement, message);
  veil.classList.toggle('on', isCovered);
}

/** Language and title of the page. */
export function labelPage() {
  const title = `COLONYTE: ${t('menu.tagline')}`;
  for (const page of new Set([document, topWindow.document])) {
    page.documentElement.lang = language();
    page.title = title;
  }
}

/** Little width or little height: the screen of a phone, upright or on its side. */
const phoneSized = matchMedia('(max-width: 639px), (max-height: 500px)');

/** A screen that is made for fingers stays compact while the player uses a gamepad. */
const madeForFingers = matchMedia('(pointer:coarse)');

/** In such a narrow window of a computer the gauges at the bottom would reach below the prompt. */
const narrow = matchMedia('(max-width: 759px)');

/**
 * The styles know the device in use and the layout by these classes:
 * touch: touch buttons. pad: a gamepad. Without both: keyboard and mouse.
 * compact: the display is laid out in groups. phone: a compact display with little room.
 * half: one of two games at the same screen, with on-left or on-right. banded: there is a strip at the bottom between the
 * two. tv: a television. child: a player without league.
 */
function showDevice(device: Device) {
  const { classList } = document.documentElement;
  const isCompact =
    device === 'touch' || (device === 'pad' && madeForFingers.matches) || narrow.matches || isHalf() || isTv();
  classList.toggle('touch', device === 'touch');
  classList.toggle('pad', device === 'pad');
  classList.toggle('compact', isCompact);
  classList.toggle('phone', isCompact && phoneSized.matches);
  classList.toggle('half', isHalf());
  classList.toggle('on-left', isHalf() && !isOnRight());
  classList.toggle('on-right', isHalf() && isOnRight());
  classList.toggle('banded', hasBand());
  classList.toggle('tv', isTv());
  classList.toggle('child', isChild());
}

export function preparePage() {
  const update = () => showDevice(deviceInUse());
  for (const shape of [phoneSized, narrow]) shape.addEventListener('change', update);
  onDevice(showDevice);
  onSeat(update);
  onPerson(update);
  update();
  labelPage();
  // another page of the game has changed the language, for example the other half of the screen
  onSavedElsewhere('lang', () => {
    const saved = load('lang');
    if (isLanguage(saved)) setLanguage(saved);
  });
  document.body.append(veil, meterElement);
  setVisible(meterElement, false);
}
