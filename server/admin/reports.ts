// What players have reported, for the admin page.
import { type AdminReport, MAX_REPORTS_SHOWN } from '../../shared/admin.ts';
import type { Game } from '../game.ts';
import type { StoredReport } from '../reports.ts';

const SETTLED_SHOWN = 30;

export function listReports({ store, families }: Game) {
  const describe = ({ subject, said, reporters, ...report }: StoredReport): AdminReport => {
    const isFamily = report.kind === 'family';
    const nameNow = isFamily ? families.get(Number(subject))?.name : store.accounts.nameOf(subject);
    return { ...report, key: isFamily ? '' : subject, nameNow: nameNow || report.name, reports: reporters.length };
  };
  return {
    waiting: store.reports.waiting(MAX_REPORTS_SHOWN).map(describe),
    count: store.reports.countWaiting(),
    settled: store.reports.settled(SETTLED_SHOWN).map(describe),
  };
}
