// The page around the game: parameters of the address, canvas, and the cover shown while something is loading.

import { language, t } from '../i18n/index.ts';
import { createElement, setText, setVisible, usesTouch } from '../ui/dom.ts';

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

export function setTouchLayout(isTouch: boolean) {
  const { classList } = document.documentElement;
  classList.toggle('touch', isTouch);
  classList.toggle('phone', isTouch && phoneSized.matches);
}

export function preparePage() {
  phoneSized.addEventListener('change', () => setTouchLayout(usesTouch()));
  labelPage();
  document.body.append(veil, meterElement);
  setVisible(meterElement, false);
}
