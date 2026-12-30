// The lessons of the first minutes. They are not strict about the order: see progress.ts and assign.ts.
import type { Job } from '../../shared/constants.ts';
import type { Ent } from '../ent.ts';
import type { Duty } from './types.ts';

interface Lesson {
  k: string;
  goal: number;
  job: Job | '';
  /** another counter that also advances it */
  alternative?: string;
}

export const BEE_LESSONS: readonly Lesson[] = [
  { k: 'emerge', goal: 1, job: '' },
  { k: 'ask', goal: 1, job: '', alternative: 'eat' },
  { k: 'clean', goal: 1, job: 'cleaner' },
  { k: 'clean', goal: 2, job: 'cleaner' },
  { k: 'feed', goal: 2, job: 'nurse' },
  { k: 'exit', goal: 1, job: '' },
  { k: 'orient', goal: 4, job: 'forager' },
  { k: 'sip', goal: 2, job: 'forager', alternative: 'gather' },
  { k: 'nectar', goal: 6, job: 'forager', alternative: 'pollen' },
];
const HORNET_LESSONS: readonly Lesson[] = [
  { k: 'exit', goal: 1, job: '' },
  { k: 'prey', goal: 1, job: '' },
  { k: 'nestfood', goal: 1, job: '' },
  { k: 'sap', goal: 20, job: '' },
];

/** The lessons of a bee are numbered from 0, those of a hornet from here. */
export const HORNET_STEP = 20;
/** Step of a duty that is not a lesson. */
export const PLAIN = 99;

export const lessonsOf = (ent: Ent) => (ent.isHornet ? HORNET_LESSONS : BEE_LESSONS);

const firstStep = (ent: Ent) => (ent.isHornet ? HORNET_STEP : 0);

/** Index of the lesson a duty stands for, or -1 for ordinary work. */
export function lessonIndex(ent: Ent, duty: Duty): number {
  const index = duty.step - firstStep(ent);
  return index >= 0 && index < lessonsOf(ent).length ? index : -1;
}

export function makeLesson(ent: Ent, index: number): Duty {
  const { k, goal, job } = lessonsOf(ent)[index]!;
  return { k, goal, n: 0, job, step: firstStep(ent) + index };
}

export const isAdvancedBy = (lesson: Lesson, counter: string) => lesson.k === counter || lesson.alternative === counter;

/** Index of the lesson to look for after this duty. */
export const lessonAfter = (ent: Ent, duty: Duty): number => {
  const index = lessonIndex(ent, duty);
  return index >= 0 ? index + 1 : (duty.next ?? lessonsOf(ent).length);
};

// ---- who has finished the lessons ----

/** The bit in the profile that stands for the lessons of this kind. */
const taughtBit = (ent: Ent) => (ent.isHornet ? 2 : 1);

export const hasFinishedLessons = (ent: Ent) => ((ent.owner?.profile.meta.taught ?? 0) & taughtBit(ent)) !== 0;

export function markLessonsFinished(ent: Ent) {
  if (!ent.owner) return;
  const { meta } = ent.owner.profile;
  meta.taught = (meta.taught ?? 0) | taughtBit(ent);
}

// ---- stored duties ----

/** Repairs a stored duty. An urgent one is over by now, and a lesson continues at its new place when the order has changed. */
export function adopt(ent: Ent) {
  const saved = ent.duty;
  const duty = saved && saved.who !== undefined ? (saved.back ?? null) : saved;
  ent.duty = duty && relocateLesson(ent, duty);
}

function relocateLesson(ent: Ent, duty: Duty): Duty | null {
  const lessons = lessonsOf(ent);
  const index = lessonIndex(ent, duty);
  if (index < 0 || lessons[index]!.k === duty.k) return duty;
  const newIndex = lessons.findIndex((lesson) => lesson.k === duty.k);
  if (newIndex < 0) return null;
  return { ...makeLesson(ent, newIndex), n: Math.min(duty.n, lessons[newIndex]!.goal) };
}
