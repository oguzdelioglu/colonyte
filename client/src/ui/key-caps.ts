// Turns placeholders such as {use} into the player's key, or into the symbol of the touch button.
import { type Action, keyName, primary } from '../game/keys.ts';
import { usesTouch } from './elements.ts';
import { type IconName, svg } from './icons.ts';

interface KeyCap {
  /** Without an action the cap shows all four movement keys. */
  action?: Action;
  icon: IconName;
}
const KEY_CAPS: Record<string, KeyCap> = {
  use: { action: 'use', icon: 'use' },
  up: { action: 'up', icon: 'up' },
  down: { action: 'down', icon: 'down' },
  attack: { action: 'attack', icon: 'sting' },
  guard: { action: 'guard', icon: 'guard' },
  warm: { action: 'warm', icon: 'warm' },
  dance: { action: 'dance', icon: 'dance' },
  dash: { action: 'dash', icon: 'dash' },
  vision: { action: 'vision', icon: 'eye' },
  wheel: { action: 'wheel', icon: 'wheel' },
  sprint: { action: 'sprint', icon: 'sprint' },
  fwd: { action: 'fwd', icon: 'up' },
  wasd: { icon: 'up' },
  map: { action: 'map', icon: 'map' },
  tab: { action: 'colony', icon: 'queen' },
  party: { action: 'party', icon: 'friend' },
  give: { action: 'give', icon: 'down' },
  surge: { action: 'surge', icon: 'surge' },
  chat: { action: 'chat', icon: 'chat' },
  skip: { action: 'skip', icon: 'skip' },
};
const MOVEMENT = ['fwd', 'left', 'back', 'right'] as const;
const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

const escapeHtml = (value: string) => value.replace(/[&<>"]/g, (character) => ENTITIES[character]!);

/** The movement keys written side by side: WASD. */
export const moveKeys = () => MOVEMENT.map((action) => keyName(primary(action))).join('');

/** Markup of a key cap or touch symbol, or '' for an unknown name. */
export const keycap = (name: string) => {
  const cap = KEY_CAPS[name];
  if (!cap) return '';
  if (usesTouch()) return `<i class="tk">${svg(cap.icon)}</i>`;
  const label = cap.action ? keyName(primary(cap.action)) : moveKeys();
  return `<kbd${label.length > 2 ? ' class="long"' : ''}>${escapeHtml(label)}</kbd>`;
};

/** Markup of a text whose placeholders are names of keys. */
export const rich = (value: string) =>
  escapeHtml(value).replace(/\{(\w+)\}/g, (placeholder, name) => keycap(name) || placeholder);
