// An adventure on two pages, from the window in which it is chosen to the page in the album: the four chapters of the lost
// sister, with the question in between whether the two want to go on, and the cold bees of the long winter. The chapters
// that are ordinary work for two are in activities.ts as well. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { Act, Hint } from '../../shared/actions.ts';
import { CHAPTERS, flowerOf, type Tale } from '../../shared/adventures.ts';
import { CARE, type JointTask, TRAIL, WAKE } from '../../shared/joint.ts';
import { styleOf } from '../../shared/lineage.ts';
import { COMB } from '../../shared/world.ts';
import { shows } from './lib/conditions.ts';
import { Couple, hasBeenTold, hasDone, hasPart } from './lib/couple.ts';
import { BESIDE, CELL, danceTheWay, flyConvoy, isOver, strikeFromBehind, work } from './lib/joint-work.ts';
import { comesTrue, evaluate, holdKey, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { HEALTHY, hoverAt, land, MEADOW, standOnCell } from './lib/standing.ts';
import { TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

const WINDOW = 'dialog.together-window[open]';
const QUESTION = '.party.ask.duo';
const YES = 'KeyY';
const NO_WINDOW = `!document.querySelector('dialog[open]')&&game.input.enabled`;
/** Where the two stand beside the exhausted bee, and how high above her they begin to land. */
const BESIDE_HER = [0.6, 4, 1.6] as const;
/** The cold bee as soon as she lies still, and the cells around her. Some of them are missing at the edge of the comb. */
const IS_NUMB = `game.net.remotes.get(game.guide.duty.foe?.[0])?.act===${Act.sleep}`;
const CELLS_AROUND = `(()=>{
  const {x,y,z,nx}=game.seen(game.guide.duty.foe[0]);
  return [[0,1.5],[0,-1.5],[1.5,0],[-1.5,0]]
    .map(([up,aside])=>game.world.nearestCell(Math.round(x/${COMB.gap})+1,nx,y+up,z+aside))
    .filter((cell)=>cell>=0);
})()`;
/** Others walk by on the comb and can push somebody aside. */
const MOST_TRIES = 6;

limitTime();
const report = new Report();
const testGame = await TestGame.start();
const couple = await Couple.open(testGame);
const { ada, bora } = couple;
const story = report.story('adventures', () => [...couple.pages]);

const heading = ([adventure, chapter]: Tale) =>
  en.adventures.heading
    .replace('{adventure}', en.stories[adventure].title)
    .replace('{n}', `${chapter + 1}`)
    .replace('{total}', `${CHAPTERS}`);
const isPlaying = ([adventure, chapter]: Tale, task: JointTask) =>
  `game.guide.duty.k==='${task}'&&game.guide.duty.tale?.join()==='${adventure},${chapter}'`;

async function openTab(page: Page, tab: string) {
  await page.keyboard.press('KeyJ');
  await page.click(`${WINDOW} .tab[data-k=${tab}]`);
}
async function closeWindow(page: Page) {
  await page.keyboard.press('KeyJ');
  await waitUntil(page, NO_WINDOW);
}
/** In good health above the meadow, beside each other. */
const meetOutside = () =>
  Promise.all(couple.pages.map((page, index) => hoverAt(page, { ...MEADOW, x: MEADOW.x + 30 * index }, 22)));

/** A chapter later the game asks both whether they want to go on, and both agree. */
async function goOn(tale: Tale, task: JointTask) {
  await meetOutside();
  await couple.bothSee(shows(QUESTION, heading(tale)));
  await couple.bothSee(shows(QUESTION, en.stories[tale[0]].chapters[tale[1]]!.title));
  await ada.keyboard.press(YES);
  await bora.keyboard.press(YES);
  await couple.bothSee(isPlaying(tale, task));
}

/** The end of a chapter: both are told what has come of it. */
async function checkEnd([adventure, chapter]: Tale) {
  const { end } = en.stories[adventure].chapters[chapter]!;
  await couple.checkEnd(end, end);
}

await story('the window has the stories, and one begins when the other one agrees', async () => {
  const tale = ['sister', 0] as const;
  await meetOutside();
  await sendDev(ada, { clear: 1 });
  await openTab(ada, 'adventures');
  await ada.click(`${WINDOW} [data-key=sister]:enabled`);
  await waitUntil(ada, NO_WINDOW);
  const question = bora.locator(QUESTION);
  await question.getByText(heading(tale)).waitFor();
  await question.getByText(en.stories.sister.chapters[0]!.text).waitFor();
  await bora.keyboard.press(YES);
  await couple.bothSee(isPlaying(tale, 'trail'));
  await couple.bothSee(hasBeenTold(en.stories.sister.chapters[0]!.text));
});

await story('chapter 1: a dance shows the way, and there each of them follows traces of her scent', async () => {
  await danceTheWay(couple);
  // high above the flowers that she has visited last
  await couple.sideBySide(30, 60);
  await couple.bothSee(hasPart('sniff'));
  const followTrail = async (page: Page) => {
    for (let trace = 0; trace < TRAIL.traces; trace++) {
      const here = await evaluate<string>(page, 'game.guide.duty.at.join()');
      await couple.toPlace(page);
      // the next one, or the last one has been found
      await waitUntil(page, `${isOver('trail')}||${hasPart('rest')}||game.guide.duty.at.join()!=='${here}'`);
    }
  };
  await Promise.all(couple.pages.map(followTrail));
  await checkEnd(['sister', 0]);
});

await story('chapter 2: the two are asked whether they go on, and drive the hunter away', async () => {
  await goOn(['sister', 1], 'decoy');
  await strikeFromBehind(couple);
  await checkEnd(['sister', 1]);
});

await story('chapter 3: one of them feeds the exhausted bee, while the other one warms her', async () => {
  await goOn(['sister', 2], 'care');
  await sendDev(ada, { set: { ...HEALTHY, nectar: CARE.crop + 0.2 } });
  await waitUntil(ada, hasPart('feed'));
  await waitUntil(bora, hasPart('warm'));
  const [x, y, z] = BESIDE_HER;
  await Promise.all([couple.toPlace(ada, [-x, y, -z]), couple.toPlace(bora, [x, y, z])]);
  await Promise.all(couple.pages.map(land));
  await Promise.all([
    work(ada, `${hasPart('warm', 'watch')}||${isOver('care')}`),
    holdKey(bora, 'KeyR', isOver('care')),
  ]);
  await checkEnd(['sister', 2]);
});

await story('chapter 4: she follows them home, and both wear the flower of the story', async () => {
  await goOn(['sister', 3], 'convoy');
  await flyConvoy(couple);
  await checkEnd(['sister', 3]);
  await couple.bothSee(hasBeenTold(en.adventures.done));
  await couple.bothSee('game.kin.style>0');
  for (const page of couple.pages)
    assert.equal(styleOf(await evaluate<number>(page, 'game.kin.style'), 'flower'), flowerOf('sister'));
});

await story('the album of both has a page with the two bees', async () => {
  for (const [page, name] of [
    [ada, 'Bora'],
    [bora, 'Ada'],
  ] as const) {
    await page.keyboard.press('Escape');
    await page.click('dialog .kin-way');
    await page.click('dialog .tab[data-k=album]');
    const row = page.locator('dialog [data-key=shared-0]');
    await row.getByText(en.stories.sister.title).waitFor();
    await row.getByText(name, { exact: false }).waitFor();
    await row.click();
    await page.locator('dialog canvas.photo').waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await waitUntil(page, NO_WINDOW);
  }
});

await story('the window says that the story is finished, and it can be played again', async () => {
  await openTab(ada, 'adventures');
  const card = ada.locator(`${WINDOW} [data-key=sister]`);
  await card.getByText(messagePattern(en.adventures.finished)).waitFor();
  await card.getByText(en.adventures.again).waitFor();
  await closeWindow(ada);
});

await story('the cold bees of the long winter: each of them needs the warmth of both', async () => {
  const tale = ['winter', 2] as const;
  await sendDev(ada, { tale });
  await couple.bothSee(isPlaying(tale, 'wake'));
  await standOnCell(ada, CELL);
  await standOnCell(bora, CELL + BESIDE);
  await couple.bothSee(hasPart('warm'));
  const warmHer = async (page: Page, isAwake: string) => {
    const cells = await evaluate<number[]>(page, CELLS_AROUND);
    await standOnCell(page, cells[couple.pages.indexOf(page)]!);
    if (await comesTrue(page, `${isAwake}||game.self.hint===${Hint.thaw}`, 3000))
      await work(page, `${isAwake}||${hasPart('watch')}`);
  };
  for (let count = 1; count <= WAKE.bees; count++) {
    const isAwake = `${isOver('wake')}||${hasDone(count)}`;
    for (let tries = 0; tries < MOST_TRIES && !(await evaluate<boolean>(ada, isAwake)); tries++) {
      // she walks away from the others for a while before she gets numb
      await couple.bothSee(`${isAwake}||${IS_NUMB}`);
      await Promise.all(couple.pages.map((page) => warmHer(page, isAwake)));
      await comesTrue(ada, isAwake, 1000);
    }
    await couple.bothSee(isAwake);
  }
  await checkEnd(tale);
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
