// A bar of tabs for the windows that have several pages.
import { type MessageKey, t } from '../../i18n/index.ts';
import { createElement, type IconName, icon } from '../dom.ts';
import { focusOn } from '../focus.ts';

export interface TabLook<Name extends string> {
  name: Name;
  icon: IconName;
  label: MessageKey;
}

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

/** `choose` runs when the player takes another tab, with the keys or by a press. It calls `mark` for the new one. */
export function createTabBar<Name extends string>(tabs: readonly TabLook<Name>[], choose: (tab: Name) => void) {
  let current: Name | null = null;
  const onkeydown = (event: Event) => {
    const step = STEPS[(event as KeyboardEvent).key];
    if (!step) return;
    event.preventDefault();
    const index = tabs.findIndex(({ name }) => name === current);
    choose(tabs[(index + step + tabs.length) % tabs.length]!.name);
    focusOn(buttonOf(current));
  };
  const buttons = tabs.map(({ name, icon: symbol, label }) => {
    const attributes = { type: 'button', role: 'tab', 'data-k': name, onclick: () => choose(name), onkeydown };
    return createElement('button', 'tab', attributes, icon(symbol), createElement('span', '', {}, t(label)));
  });
  const buttonOf = (tab: Name | null) => buttons.find((button) => button.dataset.k === tab);

  return {
    root: createElement('div', 'tabs', { role: 'tablist' }, ...buttons),
    buttonOf,
    mark(tab: Name) {
      current = tab;
      for (const button of buttons) {
        const isOpen = button.dataset.k === tab;
        button.setAttribute('aria-selected', String(isOpen));
        button.tabIndex = isOpen ? 0 : -1;
      }
      buttonOf(tab)?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
    },
  };
}
