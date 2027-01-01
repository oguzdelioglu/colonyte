// What players have reported: messages of the chat, and names of players and families. The oldest report is the first one,
// each with the time that is left until somebody should have looked at it. What is settled can be looked up for a while.
import type { AdminReport } from '../../../shared/admin.ts';
import { DECISIONS, type Decision, REPORT_HOURS, type Verdict } from '../../../shared/reports.ts';
import { REPORT_DAYS } from '../../../shared/retention.ts';
import { dateAndTime } from '../i18n/index.ts';
import { createElement, type IconName, icon, setText, setVisible } from '../ui/dom.ts';
import { createCard, createSureButton } from './card.ts';
import { type AdminKey, duration, text } from './texts.ts';

const HOUR_S = 3600;
/** From now on (s) the time that is left stands out. */
const SOON = 6 * HOUR_S;
const ICONS: Record<AdminReport['kind'], IconName> = { message: 'chat', name: 'friend', family: 'seal' };
const ABOUT: Record<'name' | 'family', AdminKey> = { name: 'reports.playerName', family: 'reports.familyName' };
const BUTTONS: Record<Decision, AdminKey> = {
  fine: 'reports.fine',
  withdrawn: 'reports.withdraw',
  muted: 'reports.mute',
  renamed: 'reports.takeName',
};
/** These ask once more. */
const SERIOUS: ReadonlySet<Decision> = new Set(['muted', 'renamed']);
const RESULTS: Record<Verdict, AdminKey> = {
  fine: 'reports.wasFine',
  withdrawn: 'reports.wasWithdrawn',
  muted: 'reports.wasMuted',
  banned: 'reports.wasBanned',
  renamed: 'reports.wasRenamed',
  gone: 'reports.wasGone',
};

export interface ReportActions {
  onOpen: (key: string) => void;
  onSettle: (id: number, decision: Decision) => void;
}

/** Of whom it is, where it was written, and the words or what kind of name it is. */
function describe({ kind, key, name, nameNow, channel, text: said }: AdminReport, onOpen: ReportActions['onOpen']) {
  const open = { type: 'button', onclick: () => onOpen(key) };
  return {
    who: key ? createElement('button', 'link', open, name) : createElement('b', '', {}, name),
    place: channel
      ? createElement('span', 'channel', { 'data-channel': channel }, text(`chat.${channel}`))
      : createElement('span', 'channel', {}, text(ABOUT[kind === 'family' ? 'family' : 'name'])),
    said: kind === 'message' ? createElement('q', 'said', {}, said) : null,
    now: nameNow === name ? null : createElement('small', '', {}, text('reports.nameNow', { name: nameNow })),
  };
}

class Row {
  readonly root: HTMLElement;
  private readonly report: AdminReport;
  private readonly due = createElement('small', 'due');

  constructor(report: AdminReport, { onOpen, onSettle }: ReportActions) {
    this.report = report;
    const { id, kind, reports } = report;
    const { who, place, said, now } = describe(report, onOpen);
    const buttons = DECISIONS[kind].map((decision) => {
      const label = text(BUTTONS[decision]);
      const settle = () => onSettle(id, decision);
      return SERIOUS.has(decision)
        ? createSureButton(label, text('reports.sure'), settle)
        : createElement('button', 'small', { type: 'button', onclick: settle }, label);
    });
    const count = createElement('span', 'reports', {}, icon('flag'), text('chat.reports', { n: reports }));
    this.root = createElement(
      'li',
      '',
      { 'data-id': id },
      icon(ICONS[kind]),
      createElement('div', '', {}, createElement('span', 'from', {}, who, place, count), said, now),
      this.due,
      createElement('div', 'c-actions', {}, ...buttons),
    );
  }

  showTime(now: number) {
    const left = REPORT_HOURS * HOUR_S - (now - this.report.at) / 1000;
    const isLate = left <= 0;
    setText(this.due, text(isLate ? 'reports.late' : 'reports.left', { time: duration(Math.abs(left)) }));
    this.due.classList.toggle('late', isLate);
    this.due.classList.toggle('soon', !isLate && left < SOON);
  }
}

export class ReportList {
  readonly root: HTMLElement;
  private readonly actions: ReportActions;
  private readonly rows = new Map<number, { row: Row; shown: string }>();
  private readonly list = createElement('ul', 'waiting scroll', { 'aria-label': text('reports.title') });
  private readonly empty = createElement('p', 'empty', {}, text('reports.empty'));
  private readonly settled = createElement('ul', 'settled scroll');
  private readonly past = createElement(
    'details',
    '',
    { hidden: true },
    createElement('summary', '', {}, text('reports.settled', { days: REPORT_DAYS })),
    this.settled,
  );
  private now = Date.now();

  constructor(actions: ReportActions) {
    this.actions = actions;
    const note = createElement('p', 'note', {}, text('reports.note', { n: REPORT_HOURS }));
    this.root = createCard('c-reports', text('reports.title'), note, this.list, this.empty, this.past);
  }

  update(waiting: AdminReport[], settled: AdminReport[]) {
    const present = new Set(waiting.map(({ id }) => id));
    for (const [id, { row }] of this.rows) {
      if (present.has(id)) continue;
      row.root.remove();
      this.rows.delete(id);
    }
    // a row that has not changed stays as it is, together with a question that one of its buttons has asked
    for (const report of waiting) {
      const shown = JSON.stringify(report);
      const known = this.rows.get(report.id);
      if (known?.shown === shown) continue;
      const row = new Row(report, this.actions);
      this.rows.set(report.id, { row, shown });
      if (known) known.row.root.replaceWith(row.root);
      else this.list.append(row.root);
    }
    setVisible(this.list, waiting.length > 0);
    setVisible(this.empty, !waiting.length);
    setVisible(this.past, settled.length > 0);
    this.settled.replaceChildren(...settled.map((report) => this.createSettled(report)));
    this.showTime(this.now);
  }

  /** Every second: how much time is left. */
  showTime(now: number) {
    this.now = now;
    for (const { row } of this.rows.values()) row.showTime(now);
  }

  private createSettled(report: AdminReport): HTMLElement {
    const { kind, verdict, at, closed } = report;
    const { who, place, said, now } = describe(report, this.actions.onOpen);
    const result = [
      verdict ? text(RESULTS[verdict]) : '',
      dateAndTime(new Date(closed)),
      text('reports.took', { time: duration((closed - at) / 1000) }),
    ];
    return createElement(
      'li',
      '',
      {},
      icon(ICONS[kind]),
      createElement('div', '', {}, createElement('span', 'from', {}, who, place), said, now),
      createElement('small', 'result', {}, result.filter(Boolean).join(' · ')),
    );
  }
}
