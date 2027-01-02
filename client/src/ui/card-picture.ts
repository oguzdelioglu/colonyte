// The pictures of the album, drawn on a photo and saved as a file: the card of a life, and the page of an adventure.
import { flowerOf, type SharedPage } from '../../../shared/adventures.ts';
import { withFlower } from '../../../shared/lineage.ts';
import type { Card } from '../game/session.ts';
import { causeOfDeath, storyText } from '../i18n/index.ts';
import type { Backdrop } from './backdrop.ts';
import { CARD_HEIGHT, CARD_WIDTH } from './card-drawing.ts';
import { createElement } from './dom.ts';
import { drawCard } from './life-card.ts';
import { coupleText, drawSharedCard } from './shared-card.ts';

/** The browser needs the address of the file for a moment after the click. */
const DOWNLOAD_MS = 4000;

const loadFont = () => document.fonts.load('700 40px Rubik').catch(() => {});

function asPicture(canvas: HTMLCanvasElement, label: string) {
  canvas.className = 'photo';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  return canvas;
}

export async function createCardPicture(backdrop: Backdrop, life: Card): Promise<HTMLCanvasElement> {
  await loadFont();
  const photo = backdrop.photo(life.kind, CARD_WIDTH, CARD_HEIGHT, life.style ?? 0);
  return asPicture(drawCard(photo, life), `${life.name}: ${causeOfDeath(life.cause)}`);
}

/** Both wear the flower of the adventure in it. name: the player. */
export async function createSharedPicture(backdrop: Backdrop, name: string, page: SharedPage) {
  await loadFont();
  const flower = flowerOf(page.adventure);
  const [own, other] = page.looks;
  const photo = backdrop.photoOfTwo(CARD_WIDTH, CARD_HEIGHT, [withFlower(own, flower), withFlower(other, flower)]);
  return asPicture(drawSharedCard(photo, name, page), `${storyText(page.adventure).title}: ${coupleText(name, page)}`);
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
