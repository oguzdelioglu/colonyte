// The symbols of platforms, systems and browsers: the sign of the brand on a tile in its colour.
import { platformName, type Source } from '../../../shared/sources.ts';
import { createElement, icon } from '../ui/dom.ts';
import { BRAND_SHAPES } from './brand-shapes.ts';
import { text } from './texts.ts';

/** Google's sign has four colours. */
const GOOGLE = [
  [
    '#4285f4',
    'M22.560 12.250c0-.78-.07-1.530-.2-2.250H12v4.260h5.920c-.26 1.370-1.040 2.530-2.210 3.310v2.770h3.570c2.080-1.920 3.280-4.740 3.280-8.090z',
  ],
  [
    '#34a853',
    'M12 23c2.970 0 5.460-.98 7.280-2.660l-3.570-2.770c-.98.66-2.230 1.060-3.710 1.060-2.860 0-5.290-1.930-6.160-4.530H2.180v2.840C3.990 20.530 7.700 23 12 23z',
  ],
  [
    '#fbbc05',
    'M5.840 14.090c-.22-.66-.35-1.360-.35-2.090s.13-1.430.35-2.090V7.070H2.180C1.430 8.550 1 10.220 1 12s.43 3.450 1.180 4.930l3.660-2.840z',
  ],
  [
    '#ea4335',
    'M12 5.380c1.620 0 3.060.56 4.210 1.640l3.150-3.150C17.450 2.090 14.970 1 12 1 7.700 1 3.990 3.470 2.180 7.070l3.660 2.840c.87-2.600 3.300-4.530 6.160-4.530z',
  ],
] as const;
/** Brands the collection does not have: simple outlines of our own. */
const OWN_SHAPES: typeof BRAND_SHAPES = {
  yandex: [
    '#fc3f1d',
    'M13.300 21h2.850V3H12c-4.170 0-6.360 2.140-6.360 5.300 0 2.520 1.200 4 3.350 5.540L5.260 21h3.090l4.160-7.910-1.440-.97c-1.750-1.180-2.600-2.100-2.600-4.080 0-1.740 1.230-2.920 3.560-2.920h1.270z',
  ],
  ecosia: ['#008009', 'M12 2 6.500 10H9l-4 6h6v6h2v-6h6l-4-6h2.500z'],
};

/** On light tiles the sign is dark. */
const LIGHT = 0.62;
function brightness(color: string): number {
  const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  return red * 0.3 + green * 0.59 + blue * 0.11;
}

const shape = (path: string, color: string) => `<path fill="${color}" d="${path}"/>`;

/** The tile of a brand, or null for one without a sign. */
function brandTile(name: string, label: string): HTMLElement | null {
  const brand = OWN_SHAPES[name] ?? BRAND_SHAPES[name];
  if (!brand) return null;
  const [color, path] = brand;
  const isGoogle = name === 'google';
  const sign = isGoogle
    ? GOOGLE.map(([part, outline]) => shape(outline, part)).join('')
    : shape(path, brightness(color) > LIGHT ? '#14130c' : '#fff');
  const tile = createElement('span', 'brand-tile', {
    style: `background:${isGoogle ? '#fff' : color}`,
    role: 'img',
    'aria-label': label,
    title: label,
  });
  tile.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${sign}</svg>`;
  return tile;
}

function plainTile(name: Parameters<typeof icon>[0], label: string): HTMLElement {
  return createElement('span', 'brand-tile plain', { role: 'img', 'aria-label': label, title: label }, icon(name));
}

const OTHER_NAMES = { invite: 'source.invite', web: 'source.web', direct: 'source.direct' } as const;
export const sourceName = (source: Source | string): string =>
  platformName(source) || text(OTHER_NAMES[source as keyof typeof OTHER_NAMES] ?? 'source.unknown');

const OTHER_ICONS = { invite: 'heart', web: 'link', direct: 'home' } as const;
export function sourceTile(source: Source | string): HTMLElement {
  const label = sourceName(source);
  return brandTile(source, label) ?? plainTile(OTHER_ICONS[source as keyof typeof OTHER_ICONS] ?? 'eye', label);
}

/** The parts of `device` in the messages of the server, see server/origin.ts. */
const DEVICE_BRANDS: Record<string, string> = {
  iPhone: 'apple',
  iPad: 'apple',
  Mac: 'apple',
  Android: 'android',
  Windows: 'windows',
  Linux: 'linux',
  ChromeOS: 'chromeos',
  Chrome: 'chrome',
  Safari: 'safari',
  Firefox: 'firefox',
  Edge: 'edge',
  Opera: 'opera',
  Samsung: 'samsung',
};
export function deviceTiles(device: string): HTMLElement[] {
  return device
    .split(' · ')
    .map((part) => brandTile(DEVICE_BRANDS[part] ?? part.toLowerCase(), part))
    .filter((tile) => tile !== null);
}
