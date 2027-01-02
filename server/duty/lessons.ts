// The lessons of the first minutes: out of the cell and into the open air at once, the work in the hive comes afterwards.
// They are not strict about the order: see progress.ts and assign.ts.
import type { Job } from '../../shared/constants.ts';
import type { Entity } from '../entity.ts';
import { type Duty, ESCORT, isComplete, isInterruption, isPause, progressTowards } from './types.ts';

interface Lesson {
  k: string;
  goal: number;
  job: Job | '';
  /** another counter that also advances it */
  alternative?: string;
}

export const BEE_LESSONS: readonly Lesson[] = [
  { k: 'emerge', goal: 1, job: '' },
  { k: 'exit', goal: 1, job: '' },
  { k: 'orient', goal: 4, job: 'forager' },
  { k: 'sip', goal: 2, job: 'forager', alternative: 'gather' },
  { k: 'nectar', goal: 6, job: 'forager', alternative: 'pollen' },
  { k: 'ask', goal: 1, job: '', alternative: 'eat' },
  { k: 'clean', goal: 2, job: 'cleaner' },
  { k: 'feed', goal: 2, job: 'nurse' },
];
const HORNET_LESSONS: readonly Lesson[] = [
  { k: 'exit', goal: 1, job: '' },
  { k: 'prey', goal: 1, job: 'guard' },
  { k: 'nestfood', goal: 1, job: 'nurse' },
  { k: 'sap', goal: 20, job: '' },
];

/** The lessons of a bee are numbered from 0, those of a hornet from here. */
export const HORNET_STEP = 20;
/** Step of a duty that is not a lesson. */
export const PLAIN = 99;

export const lessonsOf = (entity: Entity) => (entity.isHornet ? HORNET_LESSONS : BEE_LESSONS);

const firstStep = (entity: Entity) => (entity.isHornet ? HORNET_STEP : 0);

/** Index of the lesson a duty stands for, or -1 for ordinary work. */
export function lessonIndex(entity: Entity, duty: Duty): number {
  const index = duty.step - firstStep(entity);
  return index >= 0 && index < lessonsOf(entity).length ? index : -1;
}

/** `left`: the lessons that remain afterwards, by default all that follow. */
export function makeLesson(entity: Entity, index: number, left = lessonsFrom(entity, index + 1)): Duty {
  const { k, goal, job } = lessonsOf(entity)[index]!;
  return { k, goal, n: 0, job, step: firstStep(entity) + index, left };
}

export const isAdvancedBy = (lesson: Lesson, counter: string) => lesson.k === counter || lesson.alternative === counter;

/** The indexes of all lessons from this one on. */
export const lessonsFrom = (entity: Entity, first: number): number[] =>
  lessonsOf(entity).flatMap((_, index) => (index >= first ? [index] : []));

/**
 * The lessons that are still to come after this duty. Those that had to wait for the morning or for the end of the
 * winter are among them, so nobody misses the first flight.
 */
export function lessonsAfter(entity: Entity, duty: Duty): number[] {
  if (duty.left) return duty.left.filter((index) => index < lessonsOf(entity).length);
  const index = lessonIndex(entity, duty);
  return index >= 0 ? lessonsFrom(entity, index + 1) : [];
}

/** The lessons that are still to come, and before them the one that this duty stands for. */
export function openLessons(entity: Entity, duty: Duty | null): number[] {
  if (!duty) return [];
  const index = lessonIndex(entity, duty);
  const later = lessonsAfter(entity, duty);
  return index >= 0 && !isComplete(duty) ? [index, ...later] : later;
}

/** Whether somebody with this duty has left home once. From then on there is more to do than the next lesson. */
export const hasFlownOut = (entity: Entity, duty: Duty | null) =>
  !openLessons(entity, duty).some((index) => lessonsOf(entity)[index]!.k === 'exit');

// ---- who has finished the lessons ----

/** The bit in the profile that stands for the lessons of this kind. */
const taughtBit = (entity: Entity) => (entity.isHornet ? 2 : 1);

export const hasFinishedLessons = (entity: Entity) =>
  ((entity.owner?.profile.meta.taught ?? 0) & taughtBit(entity)) !== 0;

export function markLessonsFinished(entity: Entity) {
  if (!entity.owner) return;
  const { meta } = entity.owner.profile;
  meta.taught = (meta.taught ?? 0) | taughtBit(entity);
}

// ---- duties without the others ----

/** What is left of shared work for somebody who goes on alone. Null: nothing. */
export function takeAlong(entity: Entity, duty: Duty): Duty | null {
  if (duty.k === ESCORT || isPause(duty)) {
    const [next, ...later] = duty.left ?? [];
    return next === undefined ? null : makeLesson(entity, next, later);
  }
  // the scene stays with the others: it begins anew for whoever goes on alone
  const { solo, scene: _scene, cell: _cell, guests: _guests, cut: _cut, ...own } = duty;
  return solo === undefined ? own : { ...own, goal: solo, n: progressTowards(solo, duty) };
}

/**
 * Repairs a stored duty. An urgent one is over by now, those who share their work and a task for two find each other
 * again by themselves, and a lesson continues at its new place when the order has changed.
 */
export function adopt(entity: Entity) {
  const saved = entity.duty;
  const duty = saved && isInterruption(saved) ? (saved.back ?? null) : saved;
  const own = duty && takeAlong(entity, duty);
  entity.duty = own && relocateLesson(entity, own);
}

function relocateLesson(entity: Entity, duty: Duty): Duty | null {
  const lessons = lessonsOf(entity);
  const index = lessonIndex(entity, duty);
  if (index < 0) return duty;
  if (lessons[index]!.k === duty.k) return { ...duty, goal: lessons[index]!.goal };
  const newIndex = lessons.findIndex((lesson) => lesson.k === duty.k);
  if (newIndex < 0) return null;
  return { ...makeLesson(entity, newIndex), n: Math.min(duty.n, lessons[newIndex]!.goal) };
}
