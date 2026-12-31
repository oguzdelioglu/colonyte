import type { Action } from '../../game/keys.ts';
import type { MessageKey } from '../../i18n/index.ts';

/** Names of the actions that have a key. */
export const ACTION_NAMES: Record<Action, MessageKey> = {
  fwd: 'controls.forward',
  back: 'controls.backward',
  left: 'controls.left',
  right: 'controls.right',
  up: 'controls.up',
  down: 'controls.down',
  sprint: 'controls.sprint',
  dash: 'controls.dash',
  use: 'controls.use',
  attack: 'controls.attack',
  guard: 'controls.guard',
  warm: 'controls.warm',
  dance: 'controls.dance',
  vision: 'controls.vision',
  wheel: 'controls.wheel',
  skip: 'controls.skip',
  map: 'controls.map',
  colony: 'controls.colony',
  party: 'controls.party',
  chat: 'controls.chat',
  surge: 'controls.surge',
  give: 'controls.giveUp',
  pause: 'controls.pause',
};
