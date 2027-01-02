// The stage for announcements: task done, new task, urgent task, first meeting with an enemy, new level of mastery or of the
// lineage, a stronger bond, news of the family, a goal of the week, a chapter of an adventure, the next phase of a life, and
// the end of a week or a year. They are shown one after another. A new task shrinks into the task card, so the eye learns
// where to look.
import type { WornSeal } from '../game/family.ts';
import { createElement, HEXAGON_PATH, hexSvg, type IconName, svg } from './dom.ts';
import { createSeal } from './family/seal.ts';
import { calm } from './store.ts';

export type FestKind =
  | 'done'
  | 'duty'
  /** a chapter of an adventure begins */
  | 'tale'
  | 'urgent'
  | 'enemy'
  | 'level'
  | 'event'
  | 'kin'
  | 'bond'
  | 'family'
  | 'goal'
  | 'phase'
  /** a contest is over, with a prize or without one */
  | 'won'
  | 'over';
export interface Announcement {
  kind: FestKind;
  /** Small line above the title. */
  small: string;
  title: string;
  /** Line below the title, as finished markup because of the key caps. */
  sub: string;
  icon: IconName;
  /** The seal of a family takes the place of the symbol. */
  seal?: WornSeal;
  /** How long it stays, in seconds. */
  seconds: number;
  /** It is told at once: what is on the stage makes room for it, and everything else waits. */
  isFirst?: boolean;
  /** Where it flies to when it closes. */
  to?: () => DOMRect | null;
}

const MAX_WAITING = 3;
/** Longest rest of the current announcement while others wait. */
const HURRY_SECONDS = 0.9;
/** The current announcement makes room at once. */
const CUT_SECONDS = 0.05;
const CONFETTI_PIECES = 18;
const CONFETTI_COLORS = ['#f5b335', '#ffd76a', '#fff4d9', '#c97a12', '#b9d66b'];
const FLIGHT_MS = 460;
const FADE_MS = 360;
const CHECK_MARK = '<path class="ck" pathLength="1" d="M15.500 31 23 38.500 37 22.500"/>';

const CELEBRATIONS: ReadonlySet<FestKind> = new Set(['done', 'level', 'kin', 'bond', 'family', 'goal', 'won']);
/** Danger comes first: these are shown while everything else waits. */
const isPressing = ({ kind }: Announcement) => kind === 'urgent' || kind === 'enemy';
const isCelebration = ({ kind, icon }: Announcement) => CELEBRATIONS.has(kind) || (kind === 'event' && icon === 'star');

function confettiPiece(index: number): HTMLElement {
  const angle = (index / CONFETTI_PIECES) * Math.PI * 2 + Math.random() * 0.3;
  const distance = 70 + Math.random() * 90;
  const style = [
    `--x:${(Math.cos(angle) * distance * 1.35).toFixed(0)}px`,
    `--y:${(Math.sin(angle) * distance - 26).toFixed(0)}px`,
    `--r:${Math.round(Math.random() * 540 - 270)}deg`,
    `--s:${(7 + Math.random() * 8).toFixed(1)}px`,
    `--k:${CONFETTI_COLORS[index % CONFETTI_COLORS.length]}`,
    `--l:${(0.8 + Math.random() * 0.6).toFixed(2)}s`,
  ];
  return createElement('i', 'cf', { style: style.join(';') });
}

/** A symbol in a comb cell, or the seal of a family. */
function createEmblem({ kind, icon, seal }: Announcement): HTMLElement {
  if (seal) return createElement('div', 'fh', {}, createSeal(seal, seal.level));
  const isDone = kind === 'done';
  const outline = `<path class="g" d="${HEXAGON_PATH}"/><path class="f" d="${HEXAGON_PATH}"/>${isDone ? CHECK_MARK : ''}`;
  const emblem = createElement('div', 'fh');
  emblem.innerHTML = hexSvg(outline) + (isDone ? '' : svg(icon));
  return emblem;
}

function createBanner(fest: Announcement): HTMLElement {
  const text = createElement('div', 'ft');
  text.innerHTML = `<small></small><h2></h2><p>${fest.sub}</p>`;
  text.querySelector('small')!.textContent = fest.small;
  text.querySelector('h2')!.textContent = fest.title;
  return createElement('div', `fest f-${fest.kind}`, {}, createEmblem(fest), text);
}

/** Shrinks a banner into its target, then removes it. */
function flyInto(banner: HTMLElement, target: DOMRect) {
  const from = banner.getBoundingClientRect();
  const scale = Math.max(0.2, Math.min(1, target.width / Math.max(1, from.width)));
  const dx = target.left + target.width / 2 - from.left - from.width / 2;
  const dy = target.top + target.height / 2 - from.top - from.height / 2;
  const remove = () => banner.remove();
  banner
    .animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: `translate(${dx}px,${dy}px) scale(${scale * 0.72})`, opacity: 0.1 },
      ],
      { duration: FLIGHT_MS, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' },
    )
    .finished.then(remove, remove);
}

export class AnnouncementStage {
  root = createElement('div', 'fests', { role: 'status', 'aria-live': 'polite' });
  private waiting: Announcement[] = [];
  private current: Announcement | null = null;
  private banner: HTMLElement | null = null;
  private secondsLeft = 0;
  /** A moment of danger: only urgent tasks and enemies are shown, the rest waits. */
  hold = false;
  /** Whether an announcement is on the stage. */
  onBusy: (on: boolean) => void = () => {};
  /** An announcement appears. */
  onShow: (f: Announcement) => void = () => {};

  /** Something is on the stage, or is about to come: between two announcements the stage is empty for a moment. */
  get busy() {
    return this.current !== null || this.nextIndex() >= 0;
  }

  push(fest: Announcement) {
    // A new announcement replaces a waiting one of its kind, and an urgent task replaces a waiting new task.
    this.waiting = this.waiting.filter(
      (other) => other.kind !== fest.kind && !(fest.kind === 'urgent' && other.kind === 'duty'),
    );
    if (fest.kind === 'urgent' || fest.isFirst) {
      this.waiting.unshift(fest);
      this.shortenTo(CUT_SECONDS);
    } else {
      this.waiting.push(fest);
    }
    if (this.waiting.length > MAX_WAITING) this.waiting.splice(fest.isFirst ? 1 : 0, 1);
    if (this.waiting.length > 1) this.shortenTo(HURRY_SECONDS);
  }

  /** What is still waiting of this kind comes too late and is not told any more. */
  drop(kind: FestKind) {
    this.waiting = this.waiting.filter((fest) => fest.kind !== kind);
  }

  clear() {
    this.waiting = [];
    this.current = null;
    this.root.replaceChildren();
    this.banner = null;
    this.onBusy(false);
  }

  update(dt: number) {
    if (this.current) {
      if (this.hold && !isPressing(this.current)) this.shortenTo(CUT_SECONDS);
      this.secondsLeft -= dt;
      if (this.secondsLeft <= 0) this.close();
      return;
    }
    const next = this.nextIndex();
    if (next >= 0) this.open(this.waiting.splice(next, 1)[0]!);
  }

  private shortenTo(seconds: number) {
    this.secondsLeft = Math.min(this.secondsLeft, seconds);
  }

  private nextIndex() {
    return this.waiting.findIndex((fest) => !this.hold || isPressing(fest));
  }

  private open(fest: Announcement) {
    const banner = createBanner(fest);
    if (isCelebration(fest) && !calm())
      for (let i = 0; i < CONFETTI_PIECES; i++) banner.firstElementChild!.append(confettiPiece(i));
    this.root.replaceChildren(banner);
    this.banner = banner;
    this.current = fest;
    this.secondsLeft = fest.seconds;
    this.onBusy(true);
    this.onShow(fest);
  }

  private close() {
    const banner = this.banner;
    const fest = this.current;
    this.current = null;
    this.banner = null;
    if (!banner || !fest) return;
    const target = fest.to?.();
    if (target && !calm()) {
      flyInto(banner, target);
    } else {
      banner.classList.add('bye');
      setTimeout(() => banner.remove(), FADE_MS);
    }
    if (this.nextIndex() < 0) this.onBusy(false);
  }
}
