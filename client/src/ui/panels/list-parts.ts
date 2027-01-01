// The lines of the windows that list players: party, friends, family.
import { type MessageKey, t } from '../../i18n/index.ts';
import { createElement, type IconName, icon } from '../dom.ts';

type Child = Node | string | null;

/** A line of a list: picture, name with a note below, and what can be done. */
export const createRow = (picture: Node, name: Node | string, note: string, ...actions: Child[]) =>
  createElement(
    'li',
    '',
    {},
    picture,
    createElement('span', '', {}, name, note ? createElement('small', '', {}, note) : null),
    createElement('span', 'do', {}, ...actions),
  );

export const textButton = (key: string, label: MessageKey, onclick: () => void) =>
  createElement('button', 'btn', { type: 'button', 'data-key': key, onclick }, t(label));

export function iconButton(key: string, symbol: IconName, label: MessageKey, name: string, onclick: () => void) {
  const title = t(label, { name });
  const className = symbol === 'befriend' ? 'px add' : 'px';
  const attributes = { type: 'button', 'data-key': key, title, 'aria-label': title, onclick };
  return createElement('button', className, attributes, icon(symbol));
}

export const listOf = (rows: HTMLElement[]) => createElement('ul', 'pt', {}, ...rows);

/** Names with their values, side by side as long as there is room. */
export const factsOf = (facts: readonly (readonly [label: MessageKey, value: string])[]) =>
  createElement(
    'dl',
    'bond-facts',
    {},
    ...facts.map(([label, value]) =>
      createElement('div', '', {}, createElement('dt', '', {}, t(label)), createElement('dd', '', {}, value)),
    ),
  );
