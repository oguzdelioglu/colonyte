// The chat of the page: the last messages and news, and what the player writes. The server decides who reads what.
import { type Channel, type ChatLine, type ChatRefusal, MAX_CHAT_LINES } from '../../../shared/chat.ts';
import type { AgeGroup, ChatGate } from '../../../shared/chat-rules.ts';
import type { Net } from '../net/net.ts';
import { noteChatGate } from '../ui/people.ts';

export class Chat {
  /** Oldest first. */
  lines: ChatLine[] = [];
  /** Messages that have arrived while the chat was closed. */
  unread = 0;
  /** The chat is on the screen. */
  isRead = false;
  /** What stands between the player and the first message, as the server has told it last. */
  gate: ChatGate = 'ask';
  /** The age from which the chat is open in the country of the player. */
  opensAt: AgeGroup = 13;
  onGate: () => void = () => {};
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
    net.listen('chatgate', ({ is, from, young }) => {
      this.gate = is;
      this.opensAt = from;
      noteChatGate(is === 'closed' ? from : 0, !!young);
      this.onGate();
    });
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

  /** The player accepts the rules. The server answers with the gate. */
  acceptRules(age: AgeGroup) {
    this.net.send({ t: 'rules', age });
  }

  report(line: ChatLine) {
    this.net.send({ t: 'report', n: line.n });
  }

  /** The lines of a player disappear after the player was blocked. */
  forget(key: string) {
    this.lines = this.lines.filter((line) => line.key !== key);
  }
}
