// The page around the game: parameters of the address, canvas, and the cover shown while something is loading.

import { type Device, deviceInUse, onDevice } from '../game/device.ts';
import { language, t } from '../i18n/index.ts';
import { createElement, setText, setVisible } from '../ui/dom.ts';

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
  document.documentElement.lang = language();
  document.title = `COLONYTE: ${t('menu.tagline')}`;
}

/** Little width or little height: the screen of a phone, upright or on its side. */
const phoneSized = matchMedia('(max-width: 639px), (max-height: 500px)');

/** A screen that is made for fingers stays compact while the player uses a gamepad. */
const madeForFingers = matchMedia('(pointer:coarse)');

/**
 * The styles know the device in use and the layout by these classes:
 * touch: touch buttons. pad: a gamepad. Without both: keyboard and mouse.
 * compact: the display is laid out in groups. phone: a compact display on a small screen.
 */
function showDevice(device: Device) {
  const { classList } = document.documentElement;
  const isCompact = device === 'touch' || (device === 'pad' && madeForFingers.matches);
  classList.toggle('touch', device === 'touch');
  classList.toggle('pad', device === 'pad');
  classList.toggle('compact', isCompact);
  classList.toggle('phone', isCompact && phoneSized.matches);
}

export function preparePage() {
  phoneSized.addEventListener('change', () => showDevice(deviceInUse()));
  onDevice(showDevice);
  showDevice(deviceInUse());
  labelPage();
  document.body.append(veil, meterElement);
  setVisible(meterElement, false);
}
