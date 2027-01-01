// A week of the league or a year of the colony is over: what it was like, and what the player has earned with it. It is
// told in a quiet moment.
import { Kind } from '../../../../shared/constants.ts';
import type { SelfState } from '../../../../shared/protocol.ts';
import type { Outcome, YearOutcome } from '../../../../shared/results.ts';
import { amount, kilograms, t } from '../../i18n/index.ts';
import { escapeHtml } from '../dom.ts';
import type { HudContext } from './context.ts';
import { isInLesson, isQuiet } from './quiet.ts';
import type { ServerMessages } from './server-messages.ts';

const SECONDS = 7;

/** Lines of an announcement, without the empty ones. */
const linesOf = (...lines: string[]) => lines.filter(Boolean).map(escapeHtml).join('<br>');
/** What the player has earned, and what the place brings. */
function describePart({ points: earned, players, prize }: Outcome): string {
  const points = amount(earned);
  const among = players > 1 ? t('results.among', { points, n: players }) : t('results.alone', { points });
  // where the line breaks, the dot stays at its end
  return prize ? `${among}\u00a0· ${t('results.prize', { n: prize })}` : among;
}

export class ResultNews {
  private readonly context: HudContext;
  /** What is told in the next quiet moments. */
  private waiting: (() => void)[] = [];
  /** Whose news these are. */
  private token = '';

  constructor(context: HudContext) {
    this.context = context;
  }

  /** A new life begins. What is not told yet is told in it, unless somebody else plays now. */
  reset() {
    const { token } = this.context.session;
    if (token !== this.token) this.waiting = [];
    this.token = token;
  }

  add({ week, year, missed }: ServerMessages['results']) {
    if (week) this.waiting.push(() => this.tellWeek(week, !!missed));
    // whoever has just begun to learn the game has had no part in the year
    if (year && (year.place || !isInLesson(this.context))) this.waiting.push(() => this.tellYear(year));
  }

  update(self: SelfState) {
    if (this.waiting.length && isQuiet(this.context, self)) this.waiting.shift()!();
  }

  /** isWon: with confetti. */
  private announce(isWon: boolean, small: string, title: string, sub: string) {
    this.context.fest.push({ kind: isWon ? 'won' : 'over', small, title, sub, icon: 'queen', seconds: SECONDS });
    this.context.cue(isWon ? 'level' : 'event');
  }

  private tellWeek(week: Outcome, isMissed: boolean) {
    const isBest = week.place === 1;
    this.announce(
      week.prize > 0,
      t(isMissed ? 'results.weekMissed' : 'results.weekOver'),
      isBest ? t('results.weekWon') : t('results.weekPlace', { place: week.place }),
      linesOf(describePart(week), isBest ? t('results.crownYours') : ''),
    );
  }

  private tellYear(year: YearOutcome) {
    const { place, top, figures, record } = year;
    const isHornet = this.context.session.kind === Kind.hornet;
    const { pop, honey, storeys, prey } = figures;
    let title = top[0] ? t('results.yearBest', { name: top[0].name }) : t('results.yearQuiet');
    if (place) title = place === 1 ? t('results.yearWon') : t('results.yearPlace', { place });
    const ofHornets = storeys ? t('results.nestYear', { n: storeys, prey }) : '';
    const ofBees = t('results.stores', { pop: amount(pop), honey: kilograms(honey) });
    this.announce(
      year.prize > 0,
      t('results.yearOver', { n: year.no }),
      title,
      linesOf(
        isHornet ? ofHornets : ofBees,
        record && !isHornet ? t('results.record') : '',
        place ? describePart(year) : '',
      ),
    );
  }
}
