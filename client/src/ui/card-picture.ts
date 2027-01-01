// The picture of a life card: drawn on a photo of the insect, and saved as a file.
import type { Card } from '../game/session.ts';
import { causeOfDeath } from '../i18n/index.ts';
import type { Backdrop } from './backdrop.ts';
import { createElement } from './dom.ts';
import { CARD_HEIGHT, CARD_WIDTH, drawCard } from './life-card.ts';

/** The browser needs the address of the file for a moment after the click. */
const DOWNLOAD_MS = 4000;

export async function createCardPicture(backdrop: Backdrop, life: Card): Promise<HTMLCanvasElement> {
  await document.fonts.load('700 40px Rubik').catch(() => {});
  const picture = drawCard(backdrop.photo(life.kind, CARD_WIDTH, CARD_HEIGHT, life.style ?? 0), life);
  picture.className = 'photo';
  picture.setAttribute('role', 'img');
  picture.setAttribute('aria-label', `${life.name}: ${causeOfDeath(life.cause)}`);
  return picture;
}

const fileName = (name: string) => `colonyte-${name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}.png`;

const toPng = (picture: HTMLCanvasElement) =>
  new Promise<Blob>((resolve) => picture.toBlob((blob) => resolve(blob!), 'image/png'));

/** The picture as a file, for the menu with which the device shares things. */
export const toFile = async (picture: HTMLCanvasElement, name: string) =>
  new File([await toPng(picture)], fileName(name), { type: 'image/png' });

export async function savePicture(picture: HTMLCanvasElement, name: string) {
  const url = URL.createObjectURL(await toPng(picture));
  createElement('a', '', { href: url, download: fileName(name) }).click();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_MS);
}
