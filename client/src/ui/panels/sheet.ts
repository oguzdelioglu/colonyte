// The window that all panels use. The <dialog> element manages the focus and the Esc key.
import { onDevice } from '../../game/device.ts';
import { type Action, actionOf } from '../../game/keys.ts';
import { hasKeyboard } from '../../game/seat.ts';
import { type MessageKey, onLanguageChange, t } from '../../i18n/index.ts';
import { createElement, type IconName, icon, setText, usesKeys } from '../dom.ts';
import { focusOn, openDialog } from '../focus.ts';
import { stopWaiting } from './waiting.ts';

export interface OpenSheet {
  readonly dialog: HTMLDialogElement;
  readonly box: HTMLElement;
  readonly build: () => HTMLElement[];
  readonly done: () => void;
  readonly followsDevice: boolean;
}

interface SheetOptions {
  className?: string;
  /** It tells of keys, touch buttons or a gamepad, so it is built again when the player takes another device. */
  followsDevice?: boolean;
}

/** The large button comes first in every window that has one. */
const FIRST_FOCUS = '.go,.tab[aria-selected=true],.btn,button,input';
let current: OpenSheet | null = null;

export const sheetOpen = () => current !== null;

/** The element of the open window, or null. */
export const sheetElement = (): HTMLElement | null => current?.dialog ?? null;

/** Opens a window and closes the one before it. `build` runs again when the language changes, `done` when it closes. */
export function sheet(
  build: () => HTMLElement[],
  done: () => void = () => {},
  { className = '', followsDevice = false }: SheetOptions = {},
): OpenSheet {
  closeSheet(true);
  // Only a keyboard needs the focus on a button. On a touch screen it would look pressed, a gamepad has its own mark.
  const hasKeys = usesKeys();
  const attributes = { autofocus: !hasKeys && hasKeyboard(), tabindex: -1 };
  const dialog = createElement('dialog', `modal ${className}`.trim(), attributes);
  const box = createElement('div', 'sheet');
  box.append(...build());
  dialog.append(box);
  document.body.append(dialog);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (!stopWaiting()) closeSheet();
  });
  dialog.addEventListener('pointerdown', (event) => {
    if (event.target === dialog) closeSheet();
  });
  const opened: OpenSheet = { dialog, box, build, done, followsDevice };
  current = opened;
  openDialog(dialog);
  focusOn(hasKeys ? box.querySelector<HTMLElement>(FIRST_FOCUS) : dialog);
  return opened;
}

/** Puts new content into a part of a window. The focus stays on the button with the same key, and a list where it was. */
export function renew(part: HTMLElement, content: (Node | null)[]) {
  const key = part.contains(document.activeElement) && (document.activeElement as HTMLElement).dataset.key;
  const { scrollTop } = part;
  part.replaceChildren(...content.filter((node) => node !== null));
  part.scrollTop = scrollTop;
  if (key) focusOn(part.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`));
}

/** Builds the content of a window anew if it is still open. */
export function rebuildSheet(opened: OpenSheet) {
  if (current === opened) renew(opened.box, opened.build());
}

/** silent: another window follows, so nobody is told that this one closed. */
export function closeSheet(silent = false) {
  const closing = current;
  if (!closing) return;
  current = null;
  stopWaiting();
  document.documentElement.classList.remove('docked', 'dock-hud');
  closing.dialog.close();
  closing.dialog.remove();
  if (!silent) closing.done();
}

/** Back to the game: closes this window, and those that come back when it closes. */
export function leaveSheets() {
  while (current) closeSheet();
}

/** The key that opens a window closes it as well. The button with the focus may be gone, so the whole page listens. */
export function closeWithKey({ dialog }: OpenSheet, action: Action) {
  const onKeyDown = (event: KeyboardEvent) => {
    // the browser tells of a closed window a little later, and the key may come before that
    if (!dialog.open || event.repeat || actionOf(event.code) !== action) return;
    // the game would open the window again
    event.stopPropagation();
    closeSheet();
  };
  document.addEventListener('keydown', onKeyDown, true);
  dialog.addEventListener('close', () => document.removeEventListener('keydown', onKeyDown, true));
}

onLanguageChange(() => {
  if (current) rebuildSheet(current);
});
onDevice(() => {
  if (current?.followsDevice) rebuildSheet(current);
});

// ---- common parts ----

export const heading = (title: MessageKey) => createElement('h2', '', {}, t(title));

export const paragraph = (key: MessageKey) => createElement('p', '', {}, t(key));

export const divider = () => createElement('div', 'hr');

export const actionButton = (symbol: IconName, label: MessageKey, action: () => void, className = 'btn') =>
  // The event is not passed on: closeSheet would take it for `silent`.
  createElement('button', className, { type: 'button', onclick: () => action() }, icon(symbol), t(label));

/** A way that stands back behind the buttons. */
export const linkButton = (label: MessageKey, action: () => void) =>
  createElement('button', 'link', { type: 'button', onclick: () => action() }, t(label));

/** A button that asks before it acts. */
export function carefulButton(
  label: MessageKey,
  question: MessageKey,
  action: () => void,
  className = 'link',
): HTMLButtonElement {
  let isSure = false;
  const press = () => {
    if (isSure) action();
    isSure = !isSure;
    setText(button, t(isSure ? question : label));
  };
  const button = createElement('button', className, { type: 'button', onclick: press }, t(label));
  return button;
}

/** Only low windows show it: they have no room for the line of buttons below. */
export const closeButton = () =>
  createElement(
    'button',
    'kin-close',
    { type: 'button', 'aria-label': t('pause.back'), 'data-pad': 'no', onclick: () => closeSheet() },
    icon('close'),
  );

export const backButton = () =>
  createElement('button', 'btn', { type: 'button', onclick: () => closeSheet() }, t('pause.back'));
