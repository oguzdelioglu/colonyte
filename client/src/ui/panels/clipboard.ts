import { createElement } from '../dom.ts';
import { sheetElement } from './sheet.ts';

/** Copies by selecting a hidden field. Works without the clipboard interface. */
function copyFromField(value: string): boolean {
  const field = createElement('input', '', { value, readonly: true });
  const focused = document.activeElement as HTMLElement | null;
  field.style.cssText = 'position:fixed;top:0;opacity:0';
  // Outside an open dialog the field could not be selected.
  (sheetElement() ?? document.body).append(field);
  field.select();
  let isCopied = false;
  try {
    isCopied = document.execCommand('copy');
  } catch {
    // Not allowed.
  }
  field.remove();
  focused?.focus({ preventScroll: true });
  return isCopied;
}

/** Copies a text. Returns whether that worked. */
export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    // An address in the local network is plain http, where browsers offer no clipboard.
    return copyFromField(value);
  }
}
