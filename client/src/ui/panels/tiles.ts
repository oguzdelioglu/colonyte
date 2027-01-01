// The large buttons with a symbol in a comb cell, for windows that are a crossroads: the pause menu and "Who is playing?".
import { type MessageKey, t } from '../../i18n/index.ts';
import { createElement, HEXAGON_PATH, hexSvg, type IconName, icon } from '../dom.ts';

const CELL = hexSvg(`<path d="${HEXAGON_PATH}"/>`);

/** A symbol in a comb cell. */
export function createHexagon(symbol: IconName) {
  const cell = createElement('span', 'pz-hex');
  cell.innerHTML = CELL;
  cell.append(icon(symbol));
  return cell;
}

export const tileContent = (symbol: IconName, label: MessageKey, note?: MessageKey) => [
  createHexagon(symbol),
  createElement('span', '', {}, t(label), note ? createElement('small', '', {}, t(note)) : null),
];

interface TileOptions {
  className?: string;
  /** A line in small letters under the name. */
  note?: MessageKey;
  isDisabled?: boolean;
  /** The mark of a gamepad begins here. */
  isFirst?: boolean;
}

export const tile = (
  symbol: IconName,
  label: MessageKey,
  onclick: () => void,
  { className = '', note, isDisabled = false, isFirst = false }: TileOptions = {},
) =>
  createElement(
    'button',
    `pz-tile ${className}`.trim(),
    {
      type: 'button',
      'data-tile': symbol,
      'data-pad': isFirst && 'first',
      disabled: isDisabled,
      onclick: () => onclick(),
    },
    ...tileContent(symbol, label, note),
  );

/** A wide button with a note, below the tiles. */
export const wideTile = (symbol: IconName, label: MessageKey, note: MessageKey, onclick: () => void, className = '') =>
  createElement(
    'button',
    `pz-wide ${className}`.trim(),
    { type: 'button', onclick: () => onclick() },
    icon(symbol),
    createElement('span', '', {}, t(label)),
    createElement('small', '', {}, t(note)),
  );
