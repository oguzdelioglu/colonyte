import type { Action } from '../../game/keys.ts';
import type { PadAction, PadWork } from '../../game/pad-keys.ts';
import { type MessageKey, t } from '../../i18n/index.ts';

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
  together: 'controls.together',
  chat: 'controls.chat',
  surge: 'controls.surge',
  give: 'controls.giveUp',
  pause: 'controls.pause',
};

const PAD_ACTION_NAMES: Record<PadAction, MessageKey> = {
  ...ACTION_NAMES,
  run: 'controls.run',
  distance: 'controls.distance',
};

/** What a button of the gamepad does, also when it is held. */
export function padWorkText({ press, hold }: PadWork): string {
  const name = t(PAD_ACTION_NAMES[press]);
  return hold ? `${name} · ${t('pad.hold', { action: t(PAD_ACTION_NAMES[hold]) })}` : name;
}
