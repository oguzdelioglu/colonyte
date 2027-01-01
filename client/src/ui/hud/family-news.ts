// News of the family and the goals of the week. What is a feast waits for a quiet moment, one after another; the rest are
// short messages.
import { Kind } from '../../../../shared/constants.ts';
import { type FamilyNews, litCells, rimFor } from '../../../../shared/family.ts';
import type { SelfState } from '../../../../shared/protocol.ts';
import { amount, t } from '../../i18n/index.ts';
import { escapeHtml } from '../dom.ts';
import { familyNewsText } from '../family/news.ts';
import type { Announcement } from '../fest.ts';
import { GOAL_LOOKS, goalText } from '../goals.ts';
import { load, save } from '../storage.ts';
import type { HudContext } from './context.ts';
import { isInLesson, isQuiet } from './quiet.ts';
import type { ServerMessages } from './server-messages.ts';

type NewLevel = ServerMessages['familylevel'];
type ReachedGoal = ServerMessages['goal'];
type Away = ServerMessages['familyaway'];

/** News that are a small feast. */
const GOOD_NEWS: ReadonlySet<FamilyNews> = new Set(['joined', 'here']);
const WELCOME_SECONDS = 6.5;
const LEVEL_SECONDS = 5;
const GOAL_SECONDS = 4.5;
const AWAY_SECONDS = 9;
/** So many names fit into the lines of an announcement. */
const MAX_NAMES = 4;
/** What the week asks for is told once, this long (s) after the page was opened. The week is saved under this name. */
const HINT_AFTER = 75;
const HINT_SEEN = 'goals';
const HOUR_MS = 3_600_000;

export class FamilyHerald {
  private readonly context: HudContext;
  /** What is told in the next quiet moments. */
  private waiting: (() => void)[] = [];
  private level: NewLevel | null = null;
  /** Whose news these are. */
  private token = '';

  constructor(context: HudContext) {
    this.context = context;
  }

  /** A new life begins. What the last one has brought is still told, unless somebody else plays now. */
  reset() {
    const { token } = this.context.session;
    if (token !== this.token) {
      this.waiting = [];
      this.level = null;
    }
    this.token = token;
  }

  addNews({ k, by }: ServerMessages['familynews']) {
    if (k === 'founded' || k === 'youJoined') {
      this.waiting.push(() => this.welcome(by));
      return;
    }
    const isGood = GOOD_NEWS.has(k);
    const text = familyNewsText(k, by);
    if (text && !this.context.game.family.isInView)
      this.context.toasts.show(text, 'seal', { tone: isGood ? 'good' : '', seconds: 6, key: 'family' });
    this.context.cue(isGood ? 'level' : 'soft');
  }

  /** Levels that follow each other before there was time to tell them become one. */
  addLevel({ lv, from }: NewLevel) {
    this.level = { lv, from: this.level?.from ?? from };
  }

  addGoal(goal: ReachedGoal) {
    this.waiting.push(() => this.tellGoal(goal));
  }

  addAway(away: Away) {
    this.waiting.push(() => this.tellAway(away));
  }

  update(self: SelfState) {
    if (!isQuiet(this.context, self)) return;
    const next = this.waiting.shift();
    if (next) next();
    else if (this.level) this.tellLevel(this.level);
    else this.hintGoals();
  }

  /** With the seal of the family in place of a symbol, as long as the player belongs to it. */
  private announce(fest: Pick<Announcement, 'kind' | 'small' | 'title' | 'sub' | 'seconds' | 'icon'>) {
    const { now } = this.context.game.family;
    this.context.fest.push(now && fest.kind === 'family' ? { ...fest, seal: now } : fest);
    this.context.cue('level');
  }

  private welcome(name: string) {
    const isHornet = this.context.session.kind === Kind.hornet;
    this.announce({
      kind: 'family',
      small: t('family.yours'),
      title: name,
      sub: escapeHtml(t(isHornet ? 'family.hornetNote' : 'family.cornerNote')),
      icon: 'seal',
      seconds: WELCOME_SECONDS,
    });
  }

  private tellLevel({ lv: level, from }: NewLevel) {
    this.level = null;
    const { now } = this.context.game.family;
    if (!now) return;
    let sub = t('family.note');
    if (rimFor(level) > rimFor(from)) sub = t('family.newRim');
    else if (litCells(level) > litCells(from)) sub = t('family.newCell');
    this.announce({
      kind: 'family',
      small: now.name,
      title: t('family.newLevel', { level }),
      sub: escapeHtml(sub),
      icon: 'seal',
      seconds: LEVEL_SECONDS,
    });
  }

  private tellGoal({ k, n, pts, left, family }: ReachedGoal) {
    const gift = pts ? t('goals.gift', { points: pts }) : '';
    const rest = left ? t('goals.moreLeft', { n: left }) : t('goals.allDone');
    this.announce({
      kind: family ? 'family' : 'goal',
      small: t(family ? 'goals.familyReached' : 'goals.reached'),
      title: goalText(k, n),
      sub: escapeHtml([gift, family ? '' : rest].filter(Boolean).join(' · ')),
      icon: GOAL_LOOKS[k].icon,
      seconds: GOAL_SECONDS,
    });
  }

  /** What the others have done while the player was not here. */
  private tellAway({ played, level, up, goal, joined }: Away) {
    const { now } = this.context.game.family;
    if (!now) return;
    const names = played.slice(0, MAX_NAMES).map(({ by, n }) => `${by} +${amount(n)}`);
    const lines = [
      names.join(' · '),
      up ? t('family.lineLevel', { n: level }) : '',
      goal ? t('goals.familyReached') : '',
      joined.length ? t('family.lineJoined', { name: joined.slice(0, MAX_NAMES).join(', ') }) : '',
    ];
    this.announce({
      kind: 'family',
      small: t('family.whileAway'),
      title: now.name,
      sub: lines.filter(Boolean).map(escapeHtml).join('<br>'),
      icon: 'seal',
      seconds: AWAY_SECONDS,
    });
  }

  /** Once a week the player hears what it asks for. */
  private hintGoals() {
    const { game, time, toasts } = this.context;
    const { own, endsAt } = game.goals;
    if (time < HINT_AFTER || !own.length || isInLesson(this.context)) return;
    const week = String(Math.round(endsAt / HOUR_MS));
    if (load(HINT_SEEN) === week) return;
    save(HINT_SEEN, week);
    const open = own.filter(({ n, c }) => c < n).map(({ k, n }) => goalText(k, n));
    if (!open.length) return;
    toasts.show(t('goals.hint', { goals: open.join(' · ') }), 'flag', { seconds: 9, key: 'goals' });
    this.context.cue('soft');
  }
}
