// The list of keys in the settings: a press on a button, then on the new key or mouse button. Esc cancels.
import { ACTIONS, type Action, bind, keyName, primary } from '../../game/keys.ts';
import { t } from '../../i18n/index.ts';
import { createElement, setText } from '../dom.ts';
import { settings } from '../store.ts';
import { ACTION_NAMES } from './action-names.ts';

/** The click that starts the binding must not count as the new key. */
const LISTEN_DELAY_MS = 60;
const LEFT_MOUSE_BUTTON = 0;

/** Ends the binding that waits for a key, if there is one. */
let cancelCurrent: (() => void) | null = null;

/** Returns whether a binding was waiting for a key. */
export function cancelKeyBinding(): boolean {
  if (!cancelCurrent) return false;
  cancelCurrent();
  return true;
}

export function keyBinder(): HTMLElement {
  const list = createElement('div', 'binds');

  const buttonOf = (action: Action) =>
    list.children[ACTIONS.indexOf(action)]?.lastElementChild as HTMLElement | null | undefined;

  const createRow = (action: Action) => {
    const name = t(ACTION_NAMES[action]);
    const key = keyName(primary(action));
    const button: HTMLButtonElement = createElement(
      'button',
      `bind${settings.keys[action] ? ' own' : ''}`,
      { type: 'button', 'aria-label': `${name}: ${key}`, onclick: () => waitForKey(action, button) },
      key,
    );
    return createElement('div', '', {}, createElement('span', '', {}, name), button);
  };

  const draw = () => list.replaceChildren(...ACTIONS.map(createRow));

  const waitForKey = (action: Action, button: HTMLButtonElement) => {
    cancelKeyBinding();
    button.classList.add('wait');
    setText(button, t('settings.keyWaiting'));

    const finish = () => {
      removeEventListener('keydown', onKeyDown, true);
      removeEventListener('mousedown', onMouseDown, true);
      cancelCurrent = null;
      draw();
    };
    const setKey = (code: string) => {
      const isAllowed = bind(action, code);
      finish();
      if (!isAllowed) buttonOf(action)?.classList.add('no');
      buttonOf(action)?.focus({ preventScroll: true });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.code === 'Escape') finish();
      else setKey(event.code);
    };
    const onMouseDown = (event: MouseEvent) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const target = event.target as HTMLElement;
      const isClickElsewhere = event.button === LEFT_MOUSE_BUTTON && target !== button && !target.closest('.bind');
      if (isClickElsewhere) finish();
      else setKey(`Mouse${event.button}`);
    };

    cancelCurrent = finish;
    setTimeout(() => {
      if (cancelCurrent !== finish) return;
      addEventListener('keydown', onKeyDown, true);
      addEventListener('mousedown', onMouseDown, true);
    }, LISTEN_DELAY_MS);
  };

  draw();
  return list;
}
