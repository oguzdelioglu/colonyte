// A list of names and values that stay the same elements while the values change, so that a text can be selected.
import { createElement, setVisible } from '../ui/dom.ts';

export class Facts<Name extends string> {
  readonly root = createElement('dl', 'facts');
  private readonly rows = new Map<Name, { row: HTMLElement; value: HTMLElement; shown: string }>();

  constructor(labels: Record<Name, string>) {
    for (const [name, label] of Object.entries(labels) as [Name, string][]) {
      const value = createElement('dd');
      const row = createElement('div', `f-${name}`, { hidden: true }, createElement('dt', '', {}, label), value);
      this.rows.set(name, { row, value, shown: '' });
      this.root.append(row);
    }
  }

  /** An empty value hides the row. `build` makes something else of the value than a text. */
  set(name: Name, value: string, build?: () => (Node | string)[]) {
    const entry = this.rows.get(name)!;
    if (entry.shown === value) return;
    entry.shown = value;
    entry.value.replaceChildren(...(build && value ? build() : [value]));
    setVisible(entry.row, !!value);
  }
}
