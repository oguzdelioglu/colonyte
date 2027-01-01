// What players report: messages, and the names of players and families. Every report waits on the admin page until somebody
// has looked at it, which should happen within a day. What was found fine stays fine.
import type { Period } from '../../shared/ranking.ts';
import { DECISIONS, type Decision, type Verdict } from '../../shared/reports.ts';
import type { Client } from '../client.ts';
import type { Game } from '../game.ts';
import { readToken } from '../keys.ts';
import { nameKey } from '../names.ts';
import type { Reported, StoredReport } from '../reports.ts';
import { accountOnBoard } from './league.ts';
import type { ClientMessage } from './messages.ts';
import { takeName } from './naming.ts';

/** More reports of one player than these within an hour (s) do not count. */
const MOST_REPORTS = 20;
const HOUR = 3600;
const MUTE_HOURS = 24;

export class Reports {
  /** For the admin page: the list has changed. */
  onChange: () => void = () => {};
  private readonly game: Game;
  /** By account: how many reports there were since a moment, in game time. */
  private readonly counts = new Map<string, { since: number; n: number }>();

  constructor(game: Game) {
    this.game = game;
  }

  // ---- players ----

  /** Returns whether the report counts. */
  add(client: Client, reporter: string, about: Reported): boolean {
    return this.mayReport(reporter) && this.note(client, reporter, about);
  }

  /** Somebody finds the name of another player bad: of one with this key, or of one on a board of the league. */
  reportName(client: Client, { key, board, name, token }: ClientMessage) {
    const { store, friends } = this.game;
    const reporter = client.entity?.owner?.id ?? store.keys.accountOf(readToken(token));
    if (!reporter || !this.mayReport(reporter)) return;
    const shown = board ? String(name) : '';
    const subject = board ? accountOnBoard(this.game, board as Period, shown) : friends.accountOf(String(key ?? ''));
    const profile = subject && subject !== reporter ? this.game.profileOf(subject) : null;
    if (!profile) return;
    this.note(client, reporter, { kind: 'name', subject, name: shown || profile.name, text: '', channel: '', said: 0 });
  }

  private mayReport(account: string): boolean {
    const { time } = this.game;
    let count = this.counts.get(account);
    if (!count || time - count.since > HOUR) {
      count = { since: time, n: 0 };
      this.counts.set(account, count);
    }
    return ++count.n <= MOST_REPORTS;
  }

  private note(client: Client, reporter: string, about: Reported): boolean {
    const { store, journal } = this.game;
    const known = store.reports.find(about);
    if (known?.verdict === 'fine') return false;
    if (known && !known.closed && known.reporters.includes(reporter)) return true;
    store.reports.note(about, reporter);
    journal.add(`${about.kind}Reported`, client, about.name);
    this.onChange();
    return true;
  }

  // ---- the admin ----

  /** Settles a report. Returns false when it is settled already, or when it cannot be settled like this. */
  settle(id: number, decision: Decision): boolean {
    const report = this.game.store.reports.get(id);
    if (!report || report.closed || !DECISIONS[report.kind].includes(decision)) return false;
    if (report.kind === 'message') return this.settleMessage(report, decision);
    return report.kind === 'name' ? this.settleName(report, decision) : this.settleFamily(report, decision);
  }

  private settleMessage({ id, subject, said }: StoredReport, decision: Decision): boolean {
    const { chat, journal, store } = this.game;
    if (decision === 'muted') {
      chat.silence(subject, MUTE_HOURS);
      journal.add('mute', null, '', store.accounts.nameOf(subject));
      this.settleMessagesOf(subject, 'muted');
      return true;
    }
    if (decision === 'fine') chat.clear(subject, said);
    else chat.takeBack(subject, said);
    return this.close(id, decision);
  }

  private settleName({ id, subject, name }: StoredReport, decision: Decision): boolean {
    return decision === 'renamed' ? this.takeName(subject, name) : this.close(id, decision);
  }

  private settleFamily({ id, subject, name }: StoredReport, decision: Decision): boolean {
    const { families } = this.game;
    if (decision === 'renamed') families.takeName(Number(subject), name);
    else families.acceptName(Number(subject), name);
    return this.close(id, decision);
  }

  /** The player is muted or banned. With that everything is settled that was reported of the messages. */
  settleMessagesOf(account: string, verdict: 'muted' | 'banned') {
    const { chat, store } = this.game;
    for (const { id, said } of store.reports.waitingAbout('message', account)) {
      chat.takeBack(account, said);
      this.close(id, verdict);
    }
  }

  /** Takes a name away from a player: the present one, or `name`. */
  takeName(account: string, name = this.game.profileOf(account)?.name ?? ''): boolean {
    if (!takeName(this.game, account, name)) return false;
    for (const report of this.game.store.reports.waitingAbout('name', account))
      if (nameKey(report.name) === nameKey(name)) this.close(report.id, 'renamed');
    return true;
  }

  /** Something has happened to a family that settles what was reported of its names, or only of `name`. */
  settleFamilyNames(family: number, verdict: Verdict, name?: string) {
    for (const report of this.game.store.reports.waitingAbout('family', String(family)))
      if (name === undefined || report.name === name) this.close(report.id, verdict);
  }

  private close(id: number, verdict: Verdict): true {
    this.game.store.reports.close(id, verdict);
    this.onChange();
    return true;
  }

  // ---- regular work ----

  /** Seldom: forgets what is over. */
  tidy() {
    const { time, store } = this.game;
    for (const [account, { since }] of this.counts) if (time - since > HOUR) this.counts.delete(account);
    store.reports.removeOld();
  }

  /** The account of a player is deleted. */
  erase(account: string) {
    this.counts.delete(account);
    this.onChange();
  }
}
