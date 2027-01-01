// Tells the server that somebody is there, and shows its question to a player who seems to be away. The rules are on the
// server, see server/game/attendance.ts.
import { ActivityWatch } from '../game/activity.ts';
import { topWindow } from '../game/seat.ts';
import type { Session } from '../game/session.ts';
import { t } from '../i18n/index.ts';
import { StillThere } from '../ui/still-there.ts';
import { labelPage } from './page.ts';

/** While the player is active, the server hears of it this often. */
const REPORT_INTERVAL_MS = 15_000;
/** Someone who has just done something is not asked, in seconds. */
const JUST_NOW = 3;

export class Attendance {
  private readonly session: Session;
  private readonly watch = new ActivityWatch();
  private readonly question = new StillThere();
  private reportedAt = 0;
  /** The title of the page tells something to a player who is in another tab. */
  private hasOwnTitle = false;
  /** `onAsk`: the question appears. */
  private readonly onAsk: () => void;

  constructor(session: Session, onAsk: () => void) {
    this.session = session;
    this.onAsk = onAsk;
    session.secondsAway = () => this.watch.secondsAway;
    session.net.listen('away', ({ s }) => this.ask(s));
    this.watch.onActivity = () => this.report();
    this.question.onCount = (seconds) => this.showInTab(t('away.tabQuestion', { n: seconds }));
  }

  /** Shows a text as the title of the page until the player is back. */
  showInTab(text: string) {
    this.hasOwnTitle = true;
    topWindow.document.title = text;
  }

  /** The player has pressed something that is no event of the page. Returns whether that was the answer to the question. */
  noticePress(): boolean {
    return this.watch.notice();
  }

  /** The question has no meaning any more. */
  dismiss() {
    this.question.close();
  }

  private ask(seconds: number) {
    if (this.watch.secondsAway < JUST_NOW) {
      this.report(true);
      return;
    }
    this.question.ask(seconds, this.session.kind);
    this.onAsk();
  }

  /** Returns whether this was the answer to the question. */
  private report(isUrgent = false): boolean {
    if (this.hasOwnTitle) labelPage();
    this.hasOwnTitle = false;
    const isAnswer = this.question.isOpen;
    const now = performance.now();
    if (!isAnswer && !isUrgent && now - this.reportedAt < REPORT_INTERVAL_MS) return false;
    this.reportedAt = now;
    this.question.close();
    this.session.showPresence();
    return isAnswer;
  }
}
