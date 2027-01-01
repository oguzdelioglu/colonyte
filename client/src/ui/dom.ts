// Entrance to the building blocks of the interface: elements, symbols, key caps and the logotype.
export {
  type Attributes,
  createElement,
  flash,
  letterSize,
  setMarkup,
  setText,
  setVisible,
  usesCompact,
  usesKeys,
  usesPad,
  usesPhone,
  usesTouch,
} from './elements.ts';
export { CELL, HEXAGON_PATH, hexSvg, ICON_PATHS, type IconName, icon, svg } from './icons.ts';
export { type CapName, escapeHtml, keycap, moveKeys, padActionCap, padCap, padCapOf, rich } from './key-caps.ts';
export { drawLogo, logo } from './logo.ts';
