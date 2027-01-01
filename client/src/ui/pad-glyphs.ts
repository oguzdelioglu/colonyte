// Pictures of the buttons and sticks of a gamepad, drawn with our own lines: letters or plain shapes as they are printed
// on the pad, and for an unknown pad the place of the button.
import type { PadKind } from '../game/pad-kinds.ts';
import type { PadButton } from '../game/pad-maps.ts';

export type PadSymbol = PadButton | 'leftStick' | 'rightStick' | 'leftStickUp' | 'rightStickUp';

const WIDE = 32;
const SQUARE = 24;

const svg = (width: number, content: string) => `<svg viewBox="0 0 ${width} 24" aria-hidden="true">${content}</svg>`;
const word = (text: string, x: number, y: number, size: number) =>
  `<text x="${x}" y="${y}" font-size="${size}">${text}</text>`;

// ---- the four round buttons ----

type Face = 'south' | 'east' | 'west' | 'north';
const DISC = '<circle class="pg-b" cx="12" cy="12" r="10.6"/>';

const LETTERS: Record<'xbox' | 'switch', Record<Face, string>> = {
  xbox: { south: 'A', east: 'B', west: 'X', north: 'Y' },
  switch: { south: 'B', east: 'A', west: 'Y', north: 'X' },
};
const SHAPES: Record<Face, string> = {
  south: '<path class="pg-l" d="M7.600 7.600 16.400 16.400M16.400 7.600 7.600 16.400"/>',
  east: '<circle class="pg-l" cx="12" cy="12" r="5"/>',
  west: '<path class="pg-l" d="M7.600 7.600h8.800v8.800H7.600z"/>',
  north: '<path class="pg-l" d="M12 6.300 17.300 15.400H6.700z"/>',
};
const PLACES: Record<Face, readonly [number, number]> = {
  north: [12, 5.6],
  east: [18.4, 12],
  south: [12, 18.4],
  west: [5.6, 12],
};

function placeMark(face: Face): string {
  const dots = Object.entries(PLACES).map(
    ([name, [x, y]]) => `<circle class="${name === face ? 'pg-on' : 'pg-o'}" cx="${x}" cy="${y}" r="3.200"/>`,
  );
  return `<circle class="pg-b none" cx="12" cy="12" r="11.800"/>${dots.join('')}`;
}

function roundButton(face: Face, kind: PadKind): string {
  if (kind === 'generic') return svg(SQUARE, placeMark(face));
  const sign = kind === 'playstation' ? SHAPES[face] : word(LETTERS[kind][face], 12, 16.9, 13.6);
  return svg(SQUARE, DISC + sign);
}

// ---- shoulders, cross and sticks ----

const SHOULDER_NAMES: Record<PadKind, Record<'l1' | 'r1' | 'l2' | 'r2', string>> = {
  xbox: { l1: 'LB', r1: 'RB', l2: 'LT', r2: 'RT' },
  playstation: { l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2' },
  switch: { l1: 'L', r1: 'R', l2: 'ZL', r2: 'ZR' },
  generic: { l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2' },
};
/** The outer corner is round. The pictures of the right side are mirrored. */
const BUMPER =
  'M10 5.500h17a3.500 3.500 0 0 1 3.500 3.500v6a3.500 3.500 0 0 1-3.500 3.500H5A3.500 3.500 0 0 1 1.500 15 9 9 0 0 1 10 5.500z';
const TRIGGER =
  'M13 1.800h11a3.500 3.500 0 0 1 3.500 3.500v13.400a3.500 3.500 0 0 1-3.500 3.500H8a3.500 3.500 0 0 1-3.500-3.500V11C4.500 5.500 8 1.800 13 1.800z';

function shoulder(button: 'l1' | 'r1' | 'l2' | 'r2', kind: PadKind): string {
  const isRight = button.startsWith('r');
  const shape = button.endsWith('2') ? TRIGGER : BUMPER;
  const mirror = isRight ? ` transform="matrix(-1 0 0 1 ${WIDE} 0)"` : '';
  const text = word(SHOULDER_NAMES[kind][button], 16, 16.3, 12);
  return svg(WIDE, `<path class="pg-b" d="${shape}"${mirror}/>${text}`);
}

const CROSS =
  'M9.500 2.500h5a1 1 0 0 1 1 1v5h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-5h-5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1h5v-5a1 1 0 0 1 1-1z';
const ARMS: Record<string, string> = {
  dpadUp: 'M9.900 3.900h4.200v5L12 11.300 9.900 8.900z',
  dpadDown: 'M9.900 20.100h4.200v-5L12 12.700l-2.100 2.400z',
  dpadLeft: 'M3.900 9.900v4.200h5L11.300 12 8.900 9.900z',
  dpadRight: 'M20.100 9.900v4.200h-5L12.700 12l2.400-2.100z',
};

/** The knob is light, and larger with the two letters of a stick that is pressed. Pushed up, an arrow shows the way. */
function stick(name: string, isPushed = false): string {
  const y = isPushed ? 13.8 : 12;
  const radius = name.length > 1 ? 9.2 : 7.8;
  const arrow = isPushed ? '<path class="pg-on" d="M12 1.200 15 5H9z"/>' : '';
  return svg(
    SQUARE,
    `<circle class="pg-b" cx="12" cy="12" r="10.600"/><circle class="pg-k" cx="12" cy="${y}" r="${radius}"/>` +
      `<text class="dark" x="12" y="${y + 4.3}" font-size="12">${name}</text>${arrow}`,
  );
}

// ---- the two small buttons in the middle ----

const SMALL = '<rect class="pg-b" x="2.500" y="5" width="19" height="14" rx="7"/>';
const LINES = '<path class="pg-l thin" d="M8 9.300h8M8 12h8M8 14.700h8"/>';
const VIEW_SIGNS: Record<PadKind, string> = {
  xbox: '<path class="pg-l thin" d="M7.500 8.300h6v4.600h-6zM10.500 11.300h6v4.600h-6z"/>',
  playstation: '<path class="pg-l thin" d="M12 8.300v2.800M8.700 9l1.300 2.400M15.300 9 14 11.400M9 15h6"/>',
  switch: '<path class="pg-l" d="M8.300 12h7.400"/>',
  generic: '<path class="pg-l thin" d="M8 10.200h8v3.600H8z"/>',
};
const MENU_SIGNS: Record<PadKind, string> = {
  xbox: LINES,
  playstation: LINES,
  switch: '<path class="pg-l" d="M8.300 12h7.400M12 8.300v7.400"/>',
  generic: '<path class="pg-on" d="M9.500 8.300 16 12l-6.500 3.700z"/>',
};

function draw(symbol: PadSymbol, kind: PadKind): string {
  switch (symbol) {
    case 'south':
    case 'east':
    case 'west':
    case 'north':
      return roundButton(symbol, kind);
    case 'l1':
    case 'r1':
    case 'l2':
    case 'r2':
      return shoulder(symbol, kind);
    case 'view':
      return svg(SQUARE, SMALL + VIEW_SIGNS[kind]);
    case 'menu':
      return svg(SQUARE, SMALL + MENU_SIGNS[kind]);
    case 'leftStick':
      return stick('L');
    case 'leftStickUp':
      return stick('L', true);
    case 'rightStick':
      return stick('R');
    case 'rightStickUp':
      return stick('R', true);
    case 'l3':
      return stick('L3');
    case 'r3':
      return stick('R3');
    default:
      return svg(SQUARE, `<path class="pg-b" d="${CROSS}"/><path class="pg-on" d="${ARMS[symbol]}"/>`);
  }
}

/** Markup of the picture. `isHeld`: with a line below it, the button has to be held for a moment. */
export const padGlyph = (symbol: PadSymbol, kind: PadKind, isHeld = false) =>
  `<i class="pg ${kind} ${symbol}${isHeld ? ' long' : ''}">${draw(symbol, kind)}</i>`;
