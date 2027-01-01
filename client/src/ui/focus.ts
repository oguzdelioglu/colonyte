// Where the keyboard writes. The halves of a divided screen are pages of their own, and the keyboard belongs to one of
// them: a window that opens in the other half must not take it away.
import { hasKeyboard, onSeat } from '../game/seat.ts';

/** Windows that have opened without the keyboard. */
const withoutKeys = new Set<HTMLDialogElement>();

/** Opens a window above everything else. */
export function openDialog(dialog: HTMLDialogElement) {
  if (hasKeyboard()) {
    dialog.showModal();
    return;
  }
  // showModal would move the focus into this page. The styles keep the window above everything else as well.
  dialog.setAttribute('open', '');
  withoutKeys.add(dialog);
}

/** Puts the keyboard on an element, unless it belongs to the other half. */
export function focusOn(element: HTMLElement | null | undefined) {
  if (hasKeyboard()) element?.focus({ preventScroll: true });
}

// the keyboard has changed hands: from now on the open window hears it
onSeat(() => {
  if (!hasKeyboard()) return;
  for (const dialog of withoutKeys) {
    if (!dialog.isConnected || !dialog.open) continue;
    dialog.removeAttribute('open');
    dialog.showModal();
  }
  withoutKeys.clear();
});
