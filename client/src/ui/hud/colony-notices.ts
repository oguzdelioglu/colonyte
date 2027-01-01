// News about the colony itself: the message on the screen and in the chat.
import type { MessageKey } from '../../i18n/index.ts';
import type { IconName } from '../dom.ts';
import type { ToastTone } from './toasts.ts';

interface Notice {
  text: MessageKey;
  icon: IconName;
  tone: ToastTone;
}
const COLONY_NOTICES: Record<string, Notice> = {
  queendead: { text: 'notices.queenDied', icon: 'queen', tone: 'bad' },
  newqueen: { text: 'notices.queenNew', icon: 'queen', tone: 'good' },
  heirs: { text: 'notices.queensGrow', icon: 'queen', tone: 'good' },
  swarm: { text: 'notices.swarmed', icon: 'hex', tone: 'good' },
  collapse: { text: 'notices.collapsed', icon: 'hex', tone: 'bad' },
};

export const colonyNotice = (event: string): Notice | undefined =>
  Object.hasOwn(COLONY_NOTICES, event) ? COLONY_NOTICES[event] : undefined;
