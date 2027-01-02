// The task card: what to do, how far it is done, and as a second line the next step with its distance.
import type { Tale } from '../../../../shared/adventures.ts';
import { Kind } from '../../../../shared/constants.ts';
import { isContest } from '../../../../shared/joint.ts';
import { RINGS } from '../../../../shared/rings.ts';
import { isSceneTask } from '../../../../shared/scenes.ts';
import { ZONE_KEYS } from '../../../../shared/world.ts';
import { clamp } from '../../engine/math.ts';
import type { Duty, Step } from '../../game/guide.ts';
import { colorOf, type Mate } from '../../game/party.ts';
import {
  chapterHeading,
  combPlaceName,
  distance,
  dutyText,
  jobName,
  lessonProgress,
  lowerCase,
  NO_LESSON,
  percent,
  raceTime,
  type TitledText,
  t,
  taskText,
  zoneName,
} from '../../i18n/index.ts';
import type { Choice } from '../choice.ts';
import {
  CELL,
  createElement,
  flash,
  keycap,
  rich,
  setMarkup,
  setText,
  setVisible,
  svg,
  usesPhone,
  usesTouch,
} from '../dom.ts';
import type { Announcement } from '../fest.ts';
import { FOE_LOOKS } from '../foes.ts';
import { pips } from '../risk.ts';
import { companyOf, contestShares, isResult, resultBanner, scoreText } from './contest.ts';
import type { HudContext } from './context.ts';
import { beginningOf, endingOf } from './story.ts';
import { DUTY_ICON } from './symbols.ts';

/** The server reports that a task is done. */
export interface DoneMessage {
  /** Name of the task. */
  k: string;
  step: number;
  zone?: number;
  job: string;
  /** Energy gained. */
  e: number;
  xp: number;
  /** Points for the ranking. */
  pts: number;
  /** Tasks done in this life. */
  total: number;
  /** Who has done it with the player. */
  by?: string;
  /** The party has done it. */
  team?: 1;
  /** A contest of two: what the player and the other one have reached, and how often each of them has won it so far. */
  n?: number;
  rival?: number;
  wins?: [own: number, other: number];
  /** It was a chapter of an adventure. */
  tale?: Tale;
}

const ANYWHERE = ZONE_KEYS.length - 1;
/** How long the card shows that a task is done before it shows the next one. */
const DONE_SECONDS = 1.6;
/** Every this many tasks their number is mentioned. */
const MILESTONE = 5;
/** From here on the time of a race is running out. */
const RUSH_SECONDS = 8;
/** The lessons of a hornet begin with this step. They cannot be skipped. */
const FIRST_HORNET_LESSON = 20;
/** A step that is nearer needs no distance. */
const MIN_SHOWN_DISTANCE = 4;
/** On phones the card is one line. It opens for a new task, for the next step, and when it is touched, in seconds. */
const OPEN_FOR_TASK = 6.5;
const OPEN_FOR_STEP = 4.5;
const OPEN_FOR_TOUCH = 14;
/** Their progress is a share, not a count. */
const TASKS_IN_PERCENT = new Set(['water', 'resin', 'dew', 'trip', 'mouth', 'find', 'cluster', 'trail', 'care']);
/** Against the clock. */
const TIMED_RACES = new Set(['race', 'relay', 'pollenrace', 'tag']);

const isUrgent = (duty: Duty) => duty.who !== undefined;
/** A task for two, see shared/joint.ts. */
const isForTwo = (duty: Duty) => duty.mate !== undefined;
/** Everybody in the party has it, or the player accompanies one of them, see server/duty/team.ts. */
const isShared = (duty: Duty) => !!duty.team || duty.with !== undefined;
/** The task that is counted: of somebody who accompanies another one it is the one of the other. */
const countedTask = ({ k, their }: Duty) => their?.[0] ?? k;
const canSkip = ({ k, step }: Duty) => k !== 'emerge' && !(step >= FIRST_HORNET_LESSON && step < NO_LESSON);
const hasNoCount = ({ goal }: Duty) => goal <= 1 || !Number.isFinite(goal);

function createElements(onSkip: () => void, onTouch: () => void) {
  const symbol = createElement('div', 'di');
  const lesson = createElement('small', 'les');
  const title = createElement('h2');
  const count = createElement('b', 'n');
  const step = createElement('span');
  const stepDistance = createElement('span', 'far');
  const bar = createElement('div', 'bar', {}, createElement('i'));
  const shares = createElement('div', 'bar shares');
  const skip = createElement('button', 'skip', {
    type: 'button',
    tabindex: -1,
    'aria-label': t('controls.skip'),
    onclick: (event) => {
      event.stopPropagation();
      onSkip();
    },
  });
  const skipLabel = createElement('span');
  skip.innerHTML = `<span class="kb">${keycap('skip')} </span><span class="ti">${svg('skip')}</span>`;
  skip.firstElementChild!.append(skipLabel);
  const card = createElement(
    'section',
    'duty',
    { 'aria-live': 'polite', onclick: onTouch },
    symbol,
    createElement('div', 'dh', {}, lesson, title),
    count,
    createElement('p', '', {}, step, stepDistance),
    bar,
    shares,
    skip,
  );
  return { card, symbol, lesson, title, count, step, stepDistance, bar, shares, skipLabel };
}

function doneHeading({ by, team }: DoneMessage): string {
  if (by) return t('bond.doneWith', { name: by });
  return t(team ? 'party.doneTogether' : 'play.taskDone');
}

export class TaskCard {
  private elements!: ReturnType<typeof createElements>;
  private readonly context: HudContext;
  private readonly choice: Choice;
  private readonly onSkip: () => void;
  /** Text of the task, shown while there is no step. */
  private description = '';
  /** Seconds left for an urgent task or a race. */
  /** Until the time for the task is up. 0: it has none. */
  secondsLeft = 0;
  /** Progress of the last message, to notice the next ring of a flight. */
  private lastProgress = { task: '', n: 0 };
  /** Until this time the card shows that the last task is done; 0 when it does not. */
  private doneUntil = 0;
  /** The task that was announced last. */
  private announced = '';
  /** On phones: until when the whole card is visible, and the instruction it was last opened for. */
  private openUntil = 0;
  private shownStep = '';
  /** What the card says at the moment, also for the strip between the halves of a shared screen. */
  title = '';
  count = '';
  /** How the last task has ended. */
  last: DoneMessage | null = null;

  constructor(context: HudContext, choice: Choice, onSkip: () => void) {
    this.context = context;
    this.choice = choice;
    this.onSkip = onSkip;
  }

  get root(): HTMLElement {
    return this.elements.card;
  }

  /** Whether it still shows the task before this one, which is done. */
  get isDone(): boolean {
    return this.doneUntil > 0;
  }

  /** Whether the card shows an urgent task. */
  get isHot(): boolean {
    return this.root.classList.contains('hot');
  }

  private get duty(): Duty | null {
    return this.context.game.guide.duty;
  }

  build() {
    this.elements = createElements(this.onSkip, () => this.toggle());
    this.announced = '';
  }

  /** A new game begins. */
  reset() {
    this.doneUntil = 0;
    this.announced = '';
    this.lastProgress.task = '';
  }

  // ---- messages of the server ----

  /** The task or its progress changed. */
  receive(duty: Duty) {
    this.secondsLeft = duty.ttl ?? 0;
    if (this.choice.open === 'offer' && isUrgent(duty)) this.choice.drop();
    const isSameTask = this.lastProgress.task === duty.k;
    if (isSameTask && Math.floor(duty.n) > Math.floor(this.lastProgress.n)) {
      if (duty.k in RINGS) this.context.cue('ring');
      flash(this.elements.count);
    }
    this.lastProgress = { task: duty.k, n: duty.n };
    if (this.context.time >= this.doneUntil) this.refresh(true);
  }

  /** The task is done: the card shows it for a moment and the reward is announced. */
  complete(message: DoneMessage) {
    const { context, elements } = this;
    if (!context.isShown) return;
    this.last = message;
    this.doneUntil = context.time + DONE_SECONDS;
    elements.card.classList.add('ok');
    setText(elements.step, t('notices.done'));
    setText(elements.stepDistance, '');
    setText(elements.count, '');
    elements.bar.style.setProperty('--v', '1');
    elements.card.classList.remove('split');
    context.cue('done');
    const isHornet = context.session.kind === Kind.hornet;
    const rewards = [
      message.e > 0 ? t('play.rewardEnergy', { n: message.e }) : '',
      message.xp > 0 ? t('play.rewardSkill', { n: message.xp, job: jobName(message.job, isHornet) }) : '',
      message.pts > 0 ? t('play.rewardPoints', { n: message.pts }) : '',
      message.total % MILESTONE === 0 ? t('play.taskNumber', { n: message.total }) : '',
    ];
    const sub = rewards
      .filter(Boolean)
      .map((reward) => `<span>${reward}</span>`)
      .join('');
    context.fest.push(this.endOf(message, sub));
  }

  private endOf(message: DoneMessage, rewards: string): Announcement {
    if (isResult(message)) return resultBanner(message, rewards);
    if (message.tale) return endingOf(message.tale, message, rewards);
    return {
      kind: 'done',
      small: doneHeading(message),
      title: dutyText(message).title,
      sub: rewards,
      icon: 'check',
      seconds: 2,
    };
  }

  // ---- drawing ----

  /** There is something new to read on it, or it shows a lesson. */
  private get isFresh(): boolean {
    return this.context.time < this.openUntil || (!!this.duty && lessonProgress(this.duty.step) !== null);
  }

  /** Without touch nobody could open it, so it always is. */
  private get isOpen(): boolean {
    return !usesTouch() || this.isFresh;
  }

  private open(seconds: number) {
    this.openUntil = Math.max(this.openUntil, this.context.time + seconds);
  }

  /** The player touches the card: the instruction appears, or goes away again. */
  private toggle() {
    if (!usesPhone()) return;
    if (this.isOpen) this.openUntil = 0;
    else this.open(OPEN_FOR_TOUCH);
    this.context.cue('tap');
  }

  /** Runs in every frame. */
  updateTime(dt: number) {
    this.root.classList.toggle('open', this.isOpen);
    if (!this.isFresh) this.root.classList.remove('new');
    this.secondsLeft = Math.max(0, this.secondsLeft - dt);
    if (this.doneUntil && this.context.time > this.doneUntil) {
      this.doneUntil = 0;
      this.refresh(true);
    }
  }

  updateProgress() {
    if (this.doneUntil) return;
    this.drawCount();
    this.drawStep();
  }

  /** Draws the current task. `announce`: a task that is new for the player also appears on the stage. */
  refresh(announce: boolean) {
    const { duty } = this;
    setVisible(this.root, !!duty);
    if (!duty) return;
    const task = dutyText(duty);
    this.title = task.title;
    setText(this.elements.title, task.title);
    this.description = task.text;
    setMarkup(this.elements.symbol, `${CELL}${svg(DUTY_ICON[duty.k] ?? 'come')}`);
    this.drawHeading(duty);
    this.root.classList.remove('ok');
    this.root.classList.toggle('hot', isUrgent(duty));
    this.root.classList.toggle('duo', isForTwo(duty) || duty.with !== undefined);
    this.root.style.setProperty('--mate', this.mateOf(duty)?.color ?? 'var(--water)');
    this.root.classList.toggle('noskip', !canSkip(duty));
    setText(this.elements.skipLabel, t(isForTwo(duty) ? 'bond.giveUp' : 'play.anotherTask'));
    if (announce) this.announce(duty, task);
    this.drawCount();
    this.drawStep();
  }

  /** Who does this task with the player: the other one of two, or the only one with whom it is shared. */
  private mateOf({ mate, with: friend, team }: Duty): Mate | undefined {
    const { party } = this.context.game;
    const id = mate ?? friend;
    if (id !== undefined) return party.mateOf(id);
    const others = team?.filter(([n]) => n !== party.me) ?? [];
    return others.length === 1 ? party.mates.find(({ n }) => n === others[0]![0]) : undefined;
  }

  /** The line above the title: who shares the task, number of the chapter or the lesson, "urgent", or danger and series. */
  private drawHeading(duty: Duty) {
    const { lesson: heading } = this.elements;
    const who = this.companyText(duty);
    const company = who && `<span class="who">${who}</span>`;
    if (isForTwo(duty) || duty.with !== undefined) {
      const about = this.aboutTwo(duty);
      setMarkup(heading, `${company}${about && `<span>${about}</span>`}`);
      setVisible(heading, true);
      return;
    }
    const lesson = lessonProgress(duty.step);
    if (lesson || isUrgent(duty)) {
      setMarkup(heading, `<span>${lesson ? t('play.lesson', lesson) : t('play.urgentTask')}</span>${company}`);
      setVisible(heading, true);
      return;
    }
    const risk = duty.risk ?? 1;
    const { streak } = this.context.game;
    const news = `<span class="nw">${t('play.newTask')}</span>`;
    const series = streak > 1 ? `<span>${t('play.streak', { n: streak })}</span>` : '';
    const best = duty.k === 'race' ? this.bestTimeText() : '';
    setMarkup(heading, `${news}${company}${risk > 1 ? pips(risk) : ''}${best}${series}`);
    setVisible(heading, risk > 1 || streak > 1 || !!best || !!company || usesPhone());
  }

  /** The chapter, the task of the other one that the player helps with, or the best time of the two. */
  private aboutTwo({ k, tale, their, ...duty }: Duty): string {
    if (tale) return chapterHeading(tale);
    if (their) return taskText(their[0], their[1] ?? NO_LESSON).title;
    const best = k === 'relay' ? this.mateOf({ k, ...duty })?.bond?.relay : 0;
    return best ? t('bond.relayTime', { time: raceTime(best) }) : '';
  }

  /** "Together with Elif", or '' for somebody who does it alone. */
  private companyText(duty: Duty): string {
    if (!isForTwo(duty) && !isShared(duty)) return '';
    const name = this.mateOf(duty)?.name ?? duty.by;
    return name ? rich(companyOf(duty.k, name)) : t('party.withAll');
  }

  private bestTimeText(): string {
    const { best } = this.context.game.ghost;
    return best ? `<span>${t('play.raceBest', { time: raceTime(best) })}</span>` : '';
  }

  private announce(duty: Duty, task: TitledText) {
    const { context } = this;
    const about = [duty.step, duty.zone, duty.who, duty.mate, duty.with, duty.their?.[0], duty.tale?.join()];
    const key = `${duty.k}${about.join('|')}`;
    if (this.announced === key) return;
    this.announced = key;
    flash(this.root);
    const urgent = isUrgent(duty);
    if (urgent) context.toasts.remove('alarm');
    if (!context.isShown) return;
    const ownPlace = () => (this.root.hidden ? null : this.root.getBoundingClientRect());
    if (duty.tale) {
      // a story is told, also where the card alone says what a task is about
      context.fest.push(beginningOf(duty.tale, duty.k, ownPlace));
      return;
    }
    if (usesPhone()) {
      // the card tells it: a second box with the same words would only take room
      this.root.classList.add('new');
      this.open(OPEN_FOR_TASK);
      context.cue(urgent ? 'warn' : 'duty');
      return;
    }
    if (this.choice.open === 'offer' && !urgent) {
      // The player is still choosing: the task is announced when the choice closes.
      this.announced = '';
      return;
    }
    context.fest.push({
      kind: urgent ? 'urgent' : 'duty',
      small: this.announcementHeading(duty),
      title: task.title,
      sub: rich(task.text),
      icon: DUTY_ICON[duty.k] ?? 'come',
      seconds: urgent ? 3.4 : 3,
      to: ownPlace,
    });
  }

  private announcementHeading(duty: Duty): string {
    if (isUrgent(duty)) return t('play.urgentTask');
    const lesson = lessonProgress(duty.step);
    if (lesson) return t('play.lesson', lesson);
    return this.companyText(duty) || t('play.newTask');
  }

  private drawCount() {
    const { duty } = this;
    if (!duty) return;
    const { count, bar } = this.elements;
    this.count = this.countText(duty);
    setText(count, this.count);
    this.drawShares(duty);
    count.classList.toggle('rush', this.hasClock(duty) && this.secondsLeft < RUSH_SECONDS);
    bar.style.setProperty('--v', clamp(duty.n / Math.max(1e-6, duty.goal)).toFixed(3));
    setVisible(bar, !(hasNoCount(duty) && duty.n <= 0));
  }

  /** The parts of a bar that two or more fill. */
  private partsOf(duty: Duty): [color: string, share: number][] {
    const { team, n, goal, with: friend } = duty;
    const { me } = this.context.game.party;
    if (isContest(duty.k)) {
      // each from their own side
      const [own, other] = contestShares(duty, this.secondsLeft);
      return [
        [colorOf(me), own],
        ['transparent', 1 - own - other],
        [this.mateOf(duty)?.color ?? 'var(--water)', other],
      ];
    }
    if (!team || team.length < 2 || friend !== undefined) return [];
    const own = team.filter(([member]) => member === me);
    const ordered = [...own, ...team.filter(([member]) => member !== me)];
    const known = ordered.reduce((sum, [, share]) => sum + share, 0);
    return [
      ['var(--honey)', clamp(n / goal - known)],
      ...ordered.map(([member, share]): [string, number] => [colorOf(member), share]),
    ];
  }

  /** In the colours of the party: who has done how much. What was there before comes first. */
  private drawShares(duty: Duty) {
    const { card, shares } = this.elements;
    const parts = this.partsOf(duty);
    card.classList.toggle('split', parts.length > 0);
    if (!parts.length) return;
    while (shares.children.length < parts.length) shares.append(createElement('i'));
    for (const [index, part] of [...shares.children].entries()) {
      const [color, share] = parts[index] ?? ['', 0];
      (part as HTMLElement).style.cssText = `--k:${color};--w:${Number(share).toFixed(3)}`;
    }
  }

  /** A race, or a livelier task in which there is no time to lose right now. */
  private hasClock({ k, ttl }: Duty): boolean {
    return (TIMED_RACES.has(k) || isSceneTask(k)) && ttl !== undefined && this.secondsLeft > 0;
  }

  private countText(duty: Duty): string {
    const seconds = Math.ceil(this.secondsLeft);
    if (isContest(duty.k)) {
      const time = this.hasClock(duty) ? t('actions.seconds', { n: seconds }) : '';
      return [scoreText(duty), time].filter(Boolean).join(' · ');
    }
    if (this.hasClock(duty)) return `${Math.floor(duty.n)}/${duty.goal} · ${t('actions.seconds', { n: seconds })}`;
    if (isUrgent(duty)) return t('actions.seconds', { n: Math.max(0, seconds) });
    if (hasNoCount(duty)) return '';
    if (TASKS_IN_PERCENT.has(countedTask(duty))) return percent(duty.n / duty.goal);
    return `${Math.floor(duty.n)}/${Math.round(duty.goal)}`;
  }

  /** The second line: what to do right now, and how far away it is. */
  private drawStep() {
    const { duty } = this;
    if (!duty || this.doneUntil) return;
    const { step } = this.context.game.guide;
    const instruction = step ? this.stepText(step, duty) : this.description;
    if (instruction !== this.shownStep) this.open(OPEN_FOR_STEP);
    this.shownStep = instruction;
    setMarkup(this.elements.step, rich(instruction));
    setText(this.elements.stepDistance, step?.target ? this.whereText() : '');
    this.root.classList.toggle('rest', step?.messageKey === 'steps.rest');
  }

  /** In the hive also on which side of which comb. */
  private whereText(): string {
    const { way, far } = this.context.game.guide;
    const place = way?.place ? combPlaceName(way.place.comb, way.place.isFarSide) : '';
    return [place, far > MIN_SHOWN_DISTANCE ? distance(far) : ''].filter(Boolean).join(' · ');
  }

  private stepText(step: Step, duty: Duty): string {
    const animal = step.foe ? lowerCase(t(FOE_LOOKS[step.foe].name)) : '';
    const name = step.name ?? duty.by ?? '';
    return t(step.messageKey, { place: zoneName(duty.zone ?? ANYWHERE), animal, name });
  }
}
