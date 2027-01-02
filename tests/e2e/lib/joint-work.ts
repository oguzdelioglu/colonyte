// What two players do in the work for two that more than one test plays: the dance with the way, the decoy and the convoy.
// And one well-timed press after the other, as everywhere in the hive.
import type { Page } from 'playwright-core';
import { CONVOY, type JointTask } from '../../../shared/joint.ts';
import { RINGS } from '../../../shared/rings.ts';
import { type Couple, hasDone, hasPart } from './couple.ts';
import { comesTrue, evaluate, IS_BRIGHT, sendDev, waitUntil } from './page.ts';
import { cellAt, standOnCell } from './standing.ts';

/** A cell in the middle of a comb. Two bees on cells with this distance can reach each other. */
export const CELL = cellAt(3, 45, 30);
export const BESIDE = 2;
/** More presses than any work takes, also when the pictures come so slowly that many of them miss the bright zone. */
const MOST_PRESSES = 30;
/** A press that lasts longer than this has missed the bright zone. */
const LONGEST_PRESS_MS = 6000;
/** More flights around the animal than it needs to turn to one of the two. */
const MOST_BAITS = 20;

export const isOver = (task: JointTask) => `game.guide.duty.k!=='${task}'`;

/** One well-timed press after the other until the condition is true. */
export async function work(page: Page, until: string) {
  for (let i = 0; i < MOST_PRESSES && !(await evaluate<boolean>(page, until)); i++) {
    await page.keyboard.down('KeyE');
    await comesTrue(page, `${until}||${IS_BRIGHT}`, LONGEST_PRESS_MS);
    await page.keyboard.up('KeyE');
    await waitUntil(page, `!${IS_BRIGHT}`);
  }
  await waitUntil(page, until);
}

/** At home one of them dances, and the other one follows the dance until both know the way. */
export async function danceTheWay(couple: Couple) {
  const { ada, bora } = couple;
  await standOnCell(ada, CELL);
  await standOnCell(bora, CELL + BESIDE);
  await waitUntil(ada, hasPart('dance'));
  await ada.keyboard.press('KeyG');
  await couple.bothSee(hasPart('seek'));
}

/** While the animal looks at one of them, the other one strikes. */
export async function strikeFromBehind(couple: Couple) {
  const { ada, bora } = couple;
  await waitUntil(ada, 'game.guide.duty.foe');
  await couple.toPlace(ada, [12, 8, 10]);
  await couple.toPlace(bora, [-50, 14, 40]);
  for (let i = 0; i < MOST_BAITS && !(await comesTrue(bora, hasPart('strike', 'lure'), 600)); i++)
    await couple.toPlace(ada, [12, 8, 10]);
  const [striker] = await couple.whoHas('strike');
  await sendDev(striker, { slay: await evaluate<number>(striker, 'game.guide.duty.foe[1]') });
}

/** One of them flies ahead, the other one fetches back whoever strays. */
export async function flyConvoy(couple: Couple) {
  await couple.sideBySide(12);
  const [leader, shepherd] = await couple.whoHas('lead', 'pause');
  for (let ring = 1; ring <= RINGS.convoy!; ring++) {
    await couple.toPlace(leader);
    await couple.toPlace(shepherd, [0, 4, 12]);
    await couple.bothSee(`${isOver('convoy')}||${hasDone(ring)}`);
    if (!(CONVOY.straysAfter as readonly number[]).includes(ring)) continue;
    await waitUntil(shepherd, hasPart('fetch'));
    while (!(await comesTrue(shepherd, hasPart('follow'), 500))) await couple.toPlace(shepherd);
  }
}
