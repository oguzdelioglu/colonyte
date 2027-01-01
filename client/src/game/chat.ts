// The chat of the page: the last messages and news, and what the player writes. The server decides who reads what.
import { type Channel, type ChatLine, type ChatRefusal, MAX_CHAT_LINES } from '../../../shared/chat.ts';
import type { Net } from '../net/net.ts';

export class Chat {
  /** Oldest first. */
  lines: ChatLine[] = [];
  /** Messages that have arrived while the chat was closed. */
  unread = 0;
  /** The chat is on the screen. */
  isRead = false;
  /** New lines; `isOld`: they are from the time before the player came. */
  onLines: (lines: ChatLine[], isOld: boolean) => void = () => {};
  /** The server takes lines back, by their numbers. */
  onGone: (numbers: ReadonlySet<number>) => void = () => {};
  /** `text`: the message that was not sent. */
  onRefused: (why: ChatRefusal, minutes: number, text: string) => void = () => {};
  private readonly net: Net;
  private lastText = '';

  constructor(net: Net) {
    this.net = net;
    net.listen('chat', ({ l, old }) => this.receive(l, !!old));
    net.listen('chatgone', ({ l }) => this.withdraw(new Set(l)));
    net.listen('chatno', ({ why, n }) => {
      this.onRefused(why, n, this.lastText);
      this.lastText = '';
    });
  }

  private receive(lines: ChatLine[], isOld: boolean) {
    this.lines = (isOld ? lines : [...this.lines, ...lines]).slice(-MAX_CHAT_LINES);
    if (!isOld && !this.isRead) this.unread += lines.filter(({ m, me }) => m !== undefined && !me).length;
    this.onLines(lines, isOld);
  }

  private withdraw(numbers: ReadonlySet<number>) {
    this.lines = this.lines.filter(({ n }) => !numbers.has(n));
    this.onGone(numbers);
  }

  setRead(isRead: boolean) {
    this.isRead = isRead;
    if (isRead) this.unread = 0;
  }

  say(channel: Channel, text: string) {
    this.lastText = text;
    this.net.send({ t: 'chat', ch: channel, m: text });
  }

  report(line: ChatLine) {
    this.net.send({ t: 'report', n: line.n });
  }

  /** The lines of a player disappear after the player was blocked. */
  forget(key: string) {
    this.lines = this.lines.filter((line) => line.key !== key);
  }
}
