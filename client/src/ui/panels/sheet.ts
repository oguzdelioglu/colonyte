// The window that all panels use. The <dialog> element manages the focus and the Esc key.
import { type MessageKey, onLanguageChange, t } from '../../i18n/index.ts';
import { createElement, type IconName, icon, usesTouch } from '../dom.ts';
import { cancelKeyBinding } from './key-binder.ts';

interface OpenSheet {
  readonly dialog: HTMLDialogElement;
  readonly box: HTMLElement;
  readonly build: () => HTMLElement[];
  readonly done: () => void;
}

/** The large button comes first in every window that has one. */
const FIRST_FOCUS = '.go,.tab[aria-selected=true],.btn,button,input';
let current: OpenSheet | null = null;

export const sheetOpen = () => current !== null;

/** The element of the open window, or null. */
export const sheetElement = (): HTMLElement | null => current?.dialog ?? null;

/** Opens a window and closes the one before it. `build` runs again when the language changes, `done` when it closes. */
export function sheet(build: () => HTMLElement[], done: () => void = () => {}, className = ''): OpenSheet {
  closeSheet(true);
  // On touch screens no button gets the focus: nobody could use it, and it would look as if it was pressed.
  const isTouch = usesTouch();
  const dialog = createElement('dialog', `modal ${className}`.trim(), { autofocus: isTouch, tabindex: -1 });
  const box = createElement('div', 'sheet');
  box.append(...build());
  dialog.append(box);
  document.body.append(dialog);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (!cancelKeyBinding()) closeSheet();
  });
  dialog.addEventListener('pointerdown', (event) => {
    if (event.target === dialog) closeSheet();
  });
  const opened: OpenSheet = { dialog, box, build, done };
  current = opened;
  dialog.showModal();
  if (isTouch) dialog.focus({ preventScroll: true });
  else box.querySelector<HTMLElement>(FIRST_FOCUS)?.focus({ preventScroll: true });
  return opened;
}

/** Builds the content of a window anew if it is still open. */
export function rebuildSheet(opened: OpenSheet) {
  if (current === opened) opened.box.replaceChildren(...opened.build());
}

/** silent: another window follows, so nobody is told that this one closed. */
export function closeSheet(silent = false) {
  const closing = current;
  if (!closing) return;
  current = null;
  cancelKeyBinding();
  document.documentElement.classList.remove('docked', 'dock-hud');
  closing.dialog.close();
  closing.dialog.remove();
  if (!silent) closing.done();
}

onLanguageChange(() => {
  if (current) rebuildSheet(current);
});

// ---- common parts ----

export const heading = (title: MessageKey) => createElement('h2', '', {}, t(title));

export const paragraph = (key: MessageKey) => createElement('p', '', {}, t(key));

export const divider = () => createElement('div', 'hr');

export const actionButton = (symbol: IconName, label: MessageKey, action: () => void, className = 'btn') =>
  // The event is not passed on: closeSheet would take it for `silent`.
  createElement('button', className, { type: 'button', onclick: () => action() }, icon(symbol), t(label));

export const backButton = () =>
  createElement('button', 'btn', { type: 'button', onclick: () => closeSheet() }, t('pause.back'));
