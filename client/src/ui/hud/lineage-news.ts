// News of the lineage: a new level and what it opens, new entries in the notebook, and the next phase of a life. They wait
// for a quiet moment and come one after another.
import { Mode } from '../../../../shared/actions.ts';
import { type Job, jobForAge, Kind } from '../../../../shared/constants.ts';
import { type LookPlace, type Opening, openedBetween } from '../../../../shared/lineage.ts';
import type { SelfState } from '../../../../shared/protocol.ts';
import { jobName, lessonProgress, type MessageKey, NO_LESSON, t } from '../../i18n/index.ts';
import type { IconName } from '../dom.ts';
import { crestIcon } from '../lineage/dress.ts';
import { lookOfEntry } from '../lineage/entries.ts';
import { lookName } from '../lineage/names.ts';
import type { HudContext } from './context.ts';
import type { ServerMessages } from './server-messages.ts';

type NewLevel = ServerMessages['kin'];
type NewEntry = ServerMessages['note'];

/** Entries that follow each other so quickly become one message. */
const COLLECTING_SECONDS = 2.5;
/** So many entries are called by their names. */
const MAX_NAMES = 3;
/** When a level opens more than this at once, the rest is found in the window of the lineage. */
const MAX_OPENINGS = 2;
/** A bee that is suddenly older than this (in days) is another one. */
const MAX_AGE_STEP = 0.5;
const NO_AGE = -9;
const WELCOME_SECONDS = 5.5;
const OPENING_SECONDS = 3.8;
const PHASE_SECONDS = 4;

const LOOK_ICONS: Record<LookPlace, (choice: number) => IconName> = {
  crest: (choice) => crestIcon(choice) ?? 'star',
  shimmer: () => 'wing',
  flower: () => 'flower',
  trail: () => 'pollen',
};

/** What becomes the own work with each phase. A bee begins as a cleaner, so nobody is told that. */
const PHASES: Partial<Record<Job, { note: MessageKey; icon: IconName }>> = {
  nurse: { note: 'phases.nurse', icon: 'food' },
  builder: { note: 'phases.builder', icon: 'hex' },
  guard: { note: 'phases.guard', icon: 'guard' },
  forager: { note: 'phases.forager', icon: 'flower' },
};

export class LineageNews {
  private readonly context: HudContext;
  /** What is told in the next quiet moments. */
  private waiting: (() => void)[] = [];
  private level: NewLevel | null = null;
  private entries: NewEntry[] = [];
  private untilEntries = 0;
  /** Age of the bee when it was last looked at, in days. */
  private age = NO_AGE;
  /** Whose news these are. */
  private token = '';

  constructor(context: HudContext) {
    this.context = context;
  }

  /** A new life begins. What the last one has brought is still told, unless somebody else plays now. */
  reset() {
    const { token } = this.context.session;
    if (token !== this.token) {
      this.level = null;
      this.entries = [];
    }
    this.token = token;
    this.waiting = [];
    this.age = NO_AGE;
  }

  /** Levels that follow each other before there was time to tell them become one. */
  addLevel(message: NewLevel) {
    this.level = { ...message, from: this.level?.from ?? message.from };
  }

  addEntry(entry: NewEntry) {
    this.entries.push(entry);
    this.untilEntries = COLLECTING_SECONDS;
  }

  update(self: SelfState, dt: number) {
    this.watchAge(self);
    this.untilEntries -= dt;
    if (!this.isQuiet(self)) return;
    const next = this.waiting.shift();
    if (next) next();
    else if (this.level) this.tellLevel(this.level);
    else if (this.entries.length && this.untilEntries <= 0 && !this.isInLesson()) this.tellEntries();
  }

  private isQuiet({ hp, mode }: SelfState): boolean {
    const { fest } = this.context;
    return !fest.hold && !fest.busy && hp > 0 && mode !== Mode.dead && mode !== Mode.cell;
  }

  /** The lessons need the attention of a new player. */
  private isInLesson(): boolean {
    return lessonProgress(this.context.game.guide.duty?.step ?? NO_LESSON) !== null;
  }

  private tellLevel({ lv: level, from, free }: NewLevel) {
    this.level = null;
    if (from < 0) {
      this.welcome(level);
      return;
    }
    const openings = openedBetween(from, level).slice(0, MAX_OPENINGS);
    this.waiting.push(...openings.map((opening) => () => this.announceOpening(opening, level)), () =>
      this.noticeLevel(level, from, free),
    );
    this.waiting.shift()!();
  }

  /** The player has lived before there was a lineage. */
  private welcome(level: number) {
    this.context.fest.push({
      kind: 'kin',
      small: t('lineage.title'),
      title: t('lineage.welcome', { level }),
      sub: t('lineage.welcomeNote'),
      icon: 'lineage',
      seconds: WELCOME_SECONDS,
    });
    this.context.cue('level');
  }

  private announceOpening({ place, look }: Opening, level: number) {
    const news = look
      ? {
          title: t('lineage.newLook', { name: t(lookName(look.place, look.choice)) }),
          sub: t('lineage.newLookNote'),
          icon: LOOK_ICONS[look.place](look.choice),
        }
      : {
          title: t('lineage.morePlaces', { n: place ?? 0 }),
          sub: t('lineage.morePlacesNote'),
          icon: 'star' as const,
        };
    this.context.fest.push({
      kind: 'kin',
      small: t('lineage.newLevel', { level }),
      ...news,
      seconds: OPENING_SECONDS,
    });
    this.context.cue('level');
  }

  private noticeLevel(level: number, from: number, free: number) {
    const text = free ? t('lineage.levelWithPoints', { level, n: free }) : t('lineage.newLevel', { level });
    const isFirst = from === 0;
    this.context.toasts.show(isFirst ? t('lineage.firstLevel', { level }) : text, 'lineage', {
      tone: 'good',
      seconds: isFirst ? 9 : 6,
      key: 'kin',
    });
    this.context.cue('level');
  }

  private tellEntries() {
    const points = this.entries.reduce((sum, { pts }) => sum + pts, 0);
    const names = this.entries.flatMap(({ k }) => lookOfEntry(k)?.name ?? []);
    this.entries = [];
    if (!names.length) return;
    const named = names.slice(0, MAX_NAMES).join(', ');
    const more = names.length - MAX_NAMES;
    const what = more > 0 ? t('notebook.more', { what: named, n: more }) : named;
    const text = t('notebook.news', { what, points });
    this.context.toasts.show(text, 'book', { tone: 'good', seconds: 6, key: 'note' });
    this.context.cue('soft');
  }

  private watchAge({ kind, age }: SelfState) {
    const before = this.age;
    this.age = age;
    if (kind === Kind.hornet || age < before || age - before > MAX_AGE_STEP) return;
    const job = jobForAge(age);
    if (job !== jobForAge(before)) this.waiting.push(() => this.announcePhase(job, age));
  }

  private announcePhase(job: Job, age: number) {
    const phase = PHASES[job];
    if (!phase) return;
    this.context.fest.push({
      kind: 'phase',
      small: t('status.day', { day: Math.floor(age) + 1 }),
      title: t('phases.title', { job: jobName(job) }),
      sub: t(phase.note),
      icon: phase.icon,
      seconds: PHASE_SECONDS,
    });
    this.context.cue('level');
  }
}
