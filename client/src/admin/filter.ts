// The controls above a list: a row of choices with the number of hits, and a search field.
import { Kind } from '../../../shared/constants.ts';
import { amount } from '../i18n/index.ts';
import { createElement, setText } from '../ui/dom.ts';
import { text } from './texts.ts';

const SEARCH_DELAY_MS = 250;

export interface Option<Value> {
  value: Value;
  label: string;
}

/** -1 stands for every kind. */
export const ANY_KIND = -1;
export const KIND_OPTIONS = (): Option<number>[] => [
  { value: ANY_KIND, label: text('filter.anyKind') },
  { value: Kind.bee, label: text('filter.bees') },
  { value: Kind.hornet, label: text('filter.hornets') },
];

/** One of several choices. The first one lets everything through. */
export class Filter<Value extends string | number> {
  readonly root: HTMLElement;
  value: Value;
  private readonly options: readonly Option<Value>[];
  private readonly buttons = new Map<Value, HTMLButtonElement>();
  private readonly numbers = new Map<Value, HTMLElement>();

  constructor(label: string, options: readonly Option<Value>[], onChange: () => void) {
    this.options = options;
    this.value = options[0]!.value;
    this.root = createElement('div', 'filter', { role: 'group', 'aria-label': label });
    for (const { value, label: name } of options) {
      const number = createElement('small');
      const choose = () => {
        this.value = value;
        this.mark();
        onChange();
      };
      const button = createElement('button', '', { type: 'button', onclick: choose }, name, number);
      this.buttons.set(value, button);
      this.numbers.set(value, number);
      this.root.append(button);
    }
    this.mark();
  }

  fits(value: Value): boolean {
    return this.value === this.options[0]!.value || this.value === value;
  }

  showCounts(count: (value: Value) => number) {
    for (const [value, element] of this.numbers) setText(element, amount(count(value)));
  }

  private mark() {
    for (const [value, button] of this.buttons) button.setAttribute('aria-pressed', String(value === this.value));
  }
}

/** Calls the listener when the typing pauses. */
export function createSearch(label: string, onChange: () => void): HTMLInputElement {
  let timer = 0;
  return createElement('input', '', {
    type: 'search',
    placeholder: label,
    'aria-label': label,
    oninput: () => {
      clearTimeout(timer);
      timer = window.setTimeout(onChange, SEARCH_DELAY_MS);
    },
  });
}
