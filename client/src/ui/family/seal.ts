// The seal of a family: wax in its colour with twelve lobes, one for each member it can have, and its emblem. The rim
// becomes finer with the level. Beside names and in lists it is small, and shows the emblem alone.
import { FAMILY_SIZE, rimFor, type Seal } from '../../../../shared/family.ts';
import { createElement, ICON_PATHS, type IconName } from '../dom.ts';
import { emblemLook, isLine, sealColor } from './looks.ts';

const MIDDLE = 32;
/** Where two lobes meet, and the radius of a lobe. */
const VALLEY = 26;
const LOBE = 7.6;
const STEP = 360 / FAMILY_SIZE;
/** A leaf on the first lobe. */
const LEAF = 'M0-29.2c2 1.700 2 4.300 0 6.100-2-1.800-2-4.400 0-6.100z';

function drawWax(): string {
  const point = (lobe: number) => {
    const angle = (lobe * STEP * Math.PI) / 180;
    return `${(MIDDLE + VALLEY * Math.sin(angle)).toFixed(2)} ${(MIDDLE - VALLEY * Math.cos(angle)).toFixed(2)}`;
  };
  const lobes = Array.from({ length: FAMILY_SIZE }, (_, lobe) => `A${LOBE} ${LOBE} 0 0 1 ${point(lobe + 1)}`);
  return `M${point(0)}${lobes.join('')}z`;
}
const WAX = drawWax();

const LEAVES = Array.from(
  { length: FAMILY_SIZE },
  (_, lobe) => `<path d="${LEAF}" transform="translate(${MIDDLE} ${MIDDLE}) rotate(${(lobe + 0.5) * STEP})"/>`,
).join('');

/** The emblem in the middle, `size` times as large as an icon. */
const drawEmblem = (symbol: IconName, size: number) =>
  `<path class="e${isLine(symbol) ? ' ln' : ''}" fill-rule="evenodd" d="${ICON_PATHS[symbol]}" ` +
  `transform="translate(${MIDDLE} ${MIDDLE}) scale(${size}) translate(-12 -12)"/>`;

const drawing = (content: string) => `<svg viewBox="0 0 64 64" aria-hidden="true">${content}</svg>`;

/** The seal as it hangs in the comb and stands in the window of the family. */
export function createSeal({ emblem, color }: Seal, level = 0): HTMLElement {
  const rim = rimFor(level);
  const seal = createElement('span', `seal rim${rim}`, { style: `--seal:${sealColor(color)}` });
  seal.innerHTML = drawing(
    `<path class="wax" d="${WAX}"/>` +
      (rim ? `<g class="leaves">${LEAVES}</g>` : '') +
      `<circle class="dip" cx="32" cy="32" r="21"/>` +
      `<path class="shine" d="M15.500 27A17.500 17.500 0 0 1 32 14.500"/>${drawEmblem(emblemLook(emblem).icon, 1.28)}`,
  );
  return seal;
}

/** The seal beside a name, as high as its letters. */
export function createSmallSeal({ emblem, color }: Seal): HTMLElement {
  const seal = createElement('span', 'seal small', { style: `--seal:${sealColor(color)}` });
  seal.innerHTML = drawing(`<path class="wax" d="${WAX}"/>${drawEmblem(emblemLook(emblem).icon, 1.72)}`);
  return seal;
}
