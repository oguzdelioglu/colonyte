// The button under the details of a player or a family in the honey league: somebody finds the name bad.
import type { Period } from '../../../../shared/ranking.ts';
import { REPORT_HOURS } from '../../../../shared/reports.ts';
import type { Session } from '../../game/session.ts';
import { t } from '../../i18n/index.ts';
import { createElement } from '../dom.ts';
import { carefulButton } from '../panels/sheet.ts';

const thanks = () => createElement('small', 'lg-report', { role: 'status' }, t('chat.reported', { n: REPORT_HOURS }));

export class NameReports {
  private readonly session: Session;
  /** Which names were reported. */
  private readonly sent = new Set<string>();
  /** The button for the name that is shown. It stays while the ranking is drawn again. */
  private current: { about: string; root: HTMLElement } | null = null;

  constructor(session: Session) {
    this.session = session;
  }

  forFamily(id: number): HTMLElement | null {
    return this.createFor(`family ${id}`, () => this.session.reportFamily(id));
  }
  forPlayer(board: Period, name: string): HTMLElement | null {
    return this.createFor(`${board} ${name}`, () => this.session.reportName({ board, name }));
  }

  /** A button that asks before it reports, or thanks for the report. Only somebody with an account can report. */
  private createFor(about: string, send: () => void): HTMLElement | null {
    if (!this.session.token) return null;
    if (this.sent.has(about)) return thanks();
    if (this.current?.about !== about) this.current = { about, root: this.createButton(about, send) };
    return this.current.root;
  }

  private createButton(about: string, send: () => void): HTMLElement {
    const report = () => {
      this.sent.add(about);
      send();
      root.replaceWith(thanks());
    };
    const root = carefulButton('league.report', 'league.reportSure', report, 'link lg-report');
    root.dataset.key = 'report';
    return root;
  }
}
