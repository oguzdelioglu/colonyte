// The page around the game: parameters of the address, canvas, and the cover shown while something is loading.

import { language, t } from '../i18n/index.ts';
import { h, show, text } from '../ui/dom.ts';

export const parameters = new URLSearchParams(location.search);
export const canvas = document.getElementById('c') as HTMLCanvasElement;
export const meterElement = h('div', 'fpsm', { 'aria-hidden': 'true' });
const veil = h('div', '', { id: 'veil' }, h('p'));

/** Lets the browser draw a frame before heavy work goes on. */
export const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

/** Covers the whole page, with an optional message. */
export function cover(isCovered: boolean, message = '') {
  text(veil.firstElementChild as HTMLElement, message);
  veil.classList.toggle('on', isCovered);
}

/** Language and title of the page. */
export function labelPage() {
  document.documentElement.lang = language();
  document.title = `COLONYTE: ${t('menu.tagline')}`;
}

export const setTouchLayout = (isTouch: boolean) => document.documentElement.classList.toggle('touch', isTouch);

export function preparePage() {
  labelPage();
  document.body.append(veil, meterElement);
  show(meterElement, false);
}
