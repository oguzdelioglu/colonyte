// Short messages that come and go by themselves.
import { h, type IconName, icon, text } from '../dom.ts';

const MAX_TOASTS = 3;
const FADE_MS = 420;

export type ToastTone = '' | 'good' | 'bad';
interface ToastOptions {
  tone?: ToastTone;
  seconds?: number;
  /** A message with the same key takes the place of the one that is still visible. */
  key?: string;
}

const isLeaving = (toast: Element) => toast.classList.contains('bye');

export class Toasts {
  readonly root = h('div', 'toasts', { role: 'status', 'aria-live': 'polite' });
  /** Messages are dropped while the HUD is hidden. */
  isEnabled = false;

  show(message: string, symbol: IconName, { tone = '', seconds = 4, key = '' }: ToastOptions = {}) {
    if (!this.isEnabled) return;
    const existing = key ? this.find(key) : undefined;
    if (existing) {
      text(existing.lastElementChild as HTMLElement, message);
      return;
    }
    const toast = h('div', `toast ${tone}`, { 'data-k': key }, icon(symbol), h('span', '', {}, message));
    this.root.append(toast);
    setTimeout(() => {
      toast.classList.add('bye');
      setTimeout(() => toast.remove(), FADE_MS);
    }, seconds * 1000);
    const visible = [...this.root.children].filter((other) => !isLeaving(other));
    if (visible.length > MAX_TOASTS) visible[0]!.remove();
  }

  has(key: string): boolean {
    return this.find(key) !== undefined;
  }

  /** Removes the messages with this key at once. */
  remove(key: string) {
    for (const toast of this.elements()) if (toast.dataset.k === key) toast.remove();
  }

  private elements(): HTMLElement[] {
    return [...this.root.children] as HTMLElement[];
  }

  private find(key: string): HTMLElement | undefined {
    return this.elements().find((toast) => toast.dataset.k === key && !isLeaving(toast));
  }
}
