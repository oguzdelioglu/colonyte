// Adventures: stories for two bees in four chapters. Every chapter is a task for two, see joint.ts, and some of them are
// played in another way or at another place than usual. The two can take a break after each chapter: where they are in a
// story is stored with their bond. At the end both get the same flower, and a page in their albums.
import type { JointTask } from './joint.ts';
import { LOOKS } from './lineage.ts';
import { STORY_COURSES } from './rings.ts';

/** One chapter: a task, and what is different about it. */
export interface Chapter {
  k: JointTask;
  /** which way the flight takes */
  course?: number;
  /** harvest: how many robbers come, one after the other */
  raids?: number;
  /** convoy: how many bees follow */
  followers?: number;
}

/** The names are stored with the bonds and with the accounts, so they must not change. */
export const ADVENTURES = {
  // a bee has not come home from the field: the two follow her traces, feed her and bring her back
  sister: [
    { k: 'trail' },
    { k: 'decoy' },
    { k: 'care' },
    { k: 'convoy', course: STORY_COURSES.convoyHome, followers: 1 },
  ],
  // the cold half of the year: the last harvest, the storm, the frost, and the first light after it
  winter: [{ k: 'harvest', raids: 2 }, { k: 'carry' }, { k: 'wake' }, { k: 'lantern' }],
  // a part of the colony moves into a hollow tree, and the two are the scouts
  home: [
    { k: 'relay', course: STORY_COURSES.relayToHollow },
    { k: 'carry', course: STORY_COURSES.loadAtHollow },
    { k: 'duet' },
    { k: 'convoy', course: STORY_COURSES.convoyToHollow, followers: 6 },
  ],
} as const satisfies Record<string, readonly Chapter[]>;
export type Adventure = keyof typeof ADVENTURES;
export const ADVENTURE_NAMES = Object.keys(ADVENTURES) as Adventure[];
export const CHAPTERS = 4;

/** A chapter of an adventure, counted from 0. */
export type Tale = readonly [adventure: Adventure, chapter: number];

export const chapterOf = ([adventure, number]: Tale): Chapter => ADVENTURES[adventure][number]!;

/** How far two players are in each adventure: the chapter that comes next, and the day on which they have finished it for
 *  the first time, counted from 1970. 0: not yet. */
export type Tales = Partial<Record<Adventure, readonly [next: number, day: number]>>;

/** Points for the bond of the two at the end of an adventure, besides those for its chapters. */
export const ADVENTURE_POINTS = 30;

// ---- the flowers ----

/** What both wear in the end. These flowers follow after the ones that a level opens, and after the crown. */
const FIRST_FLOWER = LOOKS.flower.length + 2;
export const flowerOf = (adventure: Adventure) => FIRST_FLOWER + ADVENTURE_NAMES.indexOf(adventure);
/** The adventure that has brought this flower. */
export const adventureOf = (flower: number): Adventure | undefined => ADVENTURE_NAMES[flower - FIRST_FLOWER];

/** What two players have finished together, for the album of each of them. */
export interface SharedPage {
  adventure: Adventure;
  /** the day, counted from 1970 */
  day: number;
  /** the other one, and what both look like now */
  by: string;
  looks: [own: number, other: number];
}
