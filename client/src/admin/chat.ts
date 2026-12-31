// What the players write to each other, newest first, with a button that silences somebody. Reported messages stand out.
import type { AdminChatLine } from '../../../shared/admin.ts';
import { createElement, icon, setVisible } from '../ui/dom.ts';
import { createCard, createSureButton } from './card.ts';
import { symbolOf } from './person.ts';
import { clock, text } from './texts.ts';

const MAX_SHOWN = 200;
const MUTE_HOURS = 1;

export interface ChatActions {
  onOpen: (key: string) => void;
  onMute: (key: string, hours: number) => void;
}

export class ChatList {
  readonly root: HTMLElement;
  private readonly actions: ChatActions;
  private readonly list = createElement('ol', 'journal chat', { tabindex: 0, 'aria-label': text('chat.title') });
  private readonly empty = createElement('p', 'empty', {}, text('chat.empty'));
  private readonly rows = new Map<number, HTMLElement>();

  constructor(actions: ChatActions) {
    this.actions = actions;
    const note = createElement('p', 'note', {}, text('chat.note'));
    this.root = createCard('c-chat', text('chat.title'), note, this.list, this.empty);
  }

  /** Oldest first. */
  replace(lines: AdminChatLine[]) {
    this.rows.clear();
    this.list.replaceChildren();
    for (const line of lines) this.add(line, false);
  }

  /** A new message, or a known one that was reported. */
  add(line: AdminChatLine, isNew = true) {
    const row = this.createRow(line, isNew);
    const known = this.rows.get(line.n);
    this.rows.set(line.n, row);
    if (known) known.replaceWith(row);
    else this.list.prepend(row);
    setVisible(this.empty, false);
    if (this.rows.size <= MAX_SHOWN) return;
    const [oldest] = this.rows.keys();
    this.rows.get(oldest!)?.remove();
    this.rows.delete(oldest!);
  }

  private createRow({ channel, name, kind, key, text: message, reports, at }: AdminChatLine, isNew: boolean) {
    const { onOpen, onMute } = this.actions;
    const open = createElement('button', 'link', { type: 'button', onclick: () => onOpen(key) }, name);
    const place = createElement('span', 'channel', { 'data-channel': channel }, text(`chat.${channel}`));
    const flag = reports
      ? createElement('span', 'reports', {}, icon('flag'), text('chat.reports', { n: reports }))
      : null;
    const mute = createSureButton(text('chat.mute'), text('chat.muteSure'), () => onMute(key, MUTE_HOURS));
    return createElement(
      'li',
      [isNew ? 'fresh' : '', reports ? 'reported' : ''].join(' ').trim(),
      {},
      symbolOf(kind),
      createElement(
        'div',
        '',
        {},
        createElement('span', 'from', {}, open, place, flag),
        createElement('span', 'said', {}, message),
      ),
      createElement('div', 'end', {}, createElement('time', '', {}, clock(at)), mute),
    );
  }
}
