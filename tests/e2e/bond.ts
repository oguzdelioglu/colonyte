// Two players who play together, one at a computer and one on a phone: the window of their bond, the question for an
// activity with yes and no, a relay race from the first ring to the last one, what a stronger bond brings, and what the
// pages of both say in each of the activities. Two at one screen are in together.ts. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { BOND_POINTS, BOND_STEPS, twinStyle } from '../../shared/bond.ts';
import { isContest, JOINT_PARTS, JOINT_TASKS, type JointTask } from '../../shared/joint.ts';
import { RINGS } from '../../shared/rings.ts';
import { announces, HAS_JOINED, hasTask, PAGE_IS_READY, shows, showsToast, VEIL_IS_GONE } from './lib/conditions.ts';
import { comesTrue, evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

limitTime();
const report = new Report();
const testGame = await TestGame.start();

/** An ordinary task, which waits while the two do something together. */
const WORK = 'visit';
/** Places in the open meadow: two beside each other, and one far from both (cm). */
const HERE = { x: 300, z: 100 };
const BESIDE = { x: 340, z: 100 };
const THERE = { x: 900, z: 100 };

async function open(name: string, screen: Screen, query = '') {
  const page = await testGame.openPage(screen);
  await page.goto(`${testGame.stage.url}/?auto=${name}&q=low${query}`);
  await waitUntil(page, `${PAGE_IS_READY}&&${HAS_JOINED}&&${VEIL_IS_GONE}`);
  await sendDev(page, { set: FIT, taught: 1, duty: WORK });
  return page;
}
async function flyTo(page: Page, { x, z }: { x: number; z: number }) {
  const y = await evaluate<number>(page, `game.world.height(${x},${z})+40`);
  await sendDev(page, { tp: [x, y, z], set: FIT });
  await waitUntil(page, `Math.abs(game.self.x-(${x}))<25&&Math.abs(game.self.z-(${z}))<25`);
}
const bothSee = (condition: string) => Promise.all([ada, bora].map((page) => waitUntil(page, condition)));
const named = (message: string, name: string) => messagePattern(message, { name });
/** How many of the small cells behind a name are full. */
const PIPS = `document.querySelectorAll('.party .pm .pips .on').length`;

/** What one of the two has to do, after this many rings of the relay race. */
const hasPart = (part: string, ring: number) =>
  `game.guide.duty.part===${JSON.stringify(part)}&&game.guide.duty.n>=${ring + 1}`;
/** Whose turn it is in the relay race, and who waits. */
async function takeTurns(): Promise<[Page, Page]> {
  const isAdaFlying = (await evaluate(ada, 'game.guide.duty.part')) === 'fly';
  return isAdaFlying ? [ada, bora] : [bora, ada];
}

/** In turn with the key and with the button on the phone. The server lets nobody give up two tasks within 4 seconds. */
const GIVE_UP_PAUSE_MS = 4200;
/** Its seconds are longer when the computer is busy, so that a press may still come too early. */
const MOST_ATTEMPTS = 4;
const givenUpAt = [0, 0];
async function giveUp(task: JointTask) {
  const turn = JOINT_TASKS.indexOf(task) % 2;
  await ada.waitForTimeout(Math.max(0, givenUpAt[turn]! + GIVE_UP_PAUSE_MS - Date.now()));
  const isAdasTurn = turn === 0;
  for (let i = 0; i < MOST_ATTEMPTS && !(await evaluate<boolean>(ada, hasTask(WORK))); i++) {
    givenUpAt[turn] = Date.now();
    if (isAdasTurn) await ada.keyboard.press('KeyN');
    else await bora.tap('.duty .skip');
    await comesTrue(ada, hasTask(WORK), 1500);
  }
  await bothSee(hasTask(WORK));
  const [mate, name] = isAdasTurn ? ([bora, 'Ada'] as const) : ([ada, 'Bora'] as const);
  await waitUntil(mate, showsToast(named(en.bond.newsLeft, name)));
}

/** The card has a title, names the other one and says what to do, without a gap in the text. */
async function checkCard(page: Page, task: JointTask, mate: string) {
  const part = await evaluate<string>(page, 'game.guide.duty.part');
  assert.ok((JOINT_PARTS[task] as readonly string[]).includes(part), `${task}: ${part}`);
  await waitUntil(page, shows('.duty h2', en.tasks.duties[task].title));
  await waitUntil(page, shows('.duty .who', named(isContest(task) ? en.joint.against : en.bond.with, mate)));
  const step = await page.locator('.duty p span').first().textContent();
  assert.ok(step && !/[{}]|undefined/.test(step), `${task}, ${part}: ${step}`);
}

const ada = await open('Ada', DESKTOP);
const bora = await open('Bora', PHONE, `&with=${await evaluate<string>(ada, 'session.inv')}`);
const pages = () => [ada, bora];
await bothSee('game.party.mates.length===1');

const story = report.story('together', pages);

await story('the list on a computer has room for the names, and shows a bond that has not begun', async () => {
  await waitUntil(ada, shows('.party .pn', 'Bora'));
  const name = ada.locator('.party .pn');
  assert.ok(await name.evaluate(({ scrollWidth, clientWidth }) => clientWidth > 20 && scrollWidth <= clientWidth));
  assert.equal(await evaluate(ada, PIPS), 0);
});

await story('the window of the bond leads to the activities, and the other one agrees on the phone', async () => {
  await Promise.all([flyTo(ada, HERE), flyTo(bora, BESIDE)]);
  await ada.keyboard.press('KeyY');
  await ada.getByRole('button', { name: named(en.bond.open, 'Bora') }).click();
  await ada.getByRole('heading', { name: named(en.bond.you, 'Bora') }).waitFor();
  assert.equal(await ada.locator('.bond-gifts li').count(), BOND_STEPS.length);
  assert.equal(await ada.locator('.bond-gifts li.on').count(), 0);
  await ada.getByRole('button', { name: en.bond.ask }).click();
  await ada.getByText(en.together.asksFirst.replace('{name}', 'Bora')).waitFor();
  await ada.locator('.together-window [data-key=relay]').click();
  await waitUntil(ada, `!document.querySelector('dialog')&&game.input.enabled`);
  await waitUntil(ada, showsToast(named(en.bond.newsAsked, 'Bora')));
  const question = bora.locator('.party.ask.duo');
  await question.getByText(en.tasks.duties.relay.title).waitFor();
  await question.getByText(named(en.bond.with, 'Ada')).waitFor();
  await question.getByRole('button', { name: en.bond.agree }).tap();
  await bothSee(hasTask('relay'));
  await bothSee(`!document.querySelector('.party.ask')`);
  await waitUntil(ada, shows('.duty.duo .who', named(en.bond.with, 'Bora')));
  await waitUntil(bora, shows('.duty.duo .who', named(en.bond.with, 'Ada')));
});

await story('they fly the relay race in turn, and both have finished the task', async () => {
  const last = RINGS.relay! - 1;
  for (let ring = 0; ring <= last; ring++) {
    const [flier, waiter] = await takeTurns();
    const { x, y, z } = await evaluate<{ x: number; y: number; z: number }>(flier, 'game.guide.rings()[0]');
    await sendDev(flier, { tp: [x, y, z] });
    if (ring < last)
      await Promise.all([waitUntil(flier, hasPart('wait', ring)), waitUntil(waiter, hasPart('fly', ring))]);
  }
  await bothSee(hasTask(WORK));
  await waitUntil(ada, announces(named(en.bond.doneWith, 'Bora')));
  await bothSee(showsToast(messagePattern(en.bond.relayFirst)));
  await bothSee(`game.party.mates[0].bond.tasks===1&&game.party.mates[0].bond.points>=${BOND_POINTS.task}`);
});

await story('the phone asks for a surprise, and the other one says no with a key', async () => {
  await Promise.all([flyTo(ada, HERE), flyTo(bora, BESIDE)]);
  await bora.tap('.party .pm');
  await bora.getByRole('button', { name: named(en.bond.open, 'Ada') }).tap();
  await bora.getByRole('button', { name: en.bond.ask }).tap();
  await bora.getByRole('button', { name: en.together.surprise }).tap();
  await ada.locator('.party.ask.duo').getByText(named(en.bond.with, 'Bora')).waitFor();
  await ada.keyboard.press('KeyX');
  await waitUntil(bora, showsToast(named(en.bond.newsDeclined, 'Ada')));
  await waitUntil(ada, `!document.querySelector('.party.ask')`);
  assert.equal(await evaluate(ada, 'game.guide.duty.k'), WORK);
});

await story('companions: both hear of the new step, and a call leads one to the other', async () => {
  await sendDev(ada, { bond: BOND_STEPS[1] });
  await bothSee(announces(messagePattern(en.bond.step2)));
  await bothSee(`${PIPS}===2`);
  await flyTo(bora, THERE);
  await ada.keyboard.press('Digit1');
  await waitUntil(bora, `game.guide.step.messageKey==='steps.goToMate'`);
  await waitUntil(bora, showsToast(named(en.bond.calls, 'Ada')));
  await waitUntil(bora, shows('.duty', named(en.steps.goToMate, 'Ada')));
  // right to the other one, who has drifted a little in the wind
  const { x, z } = await evaluate<{ x: number; z: number }>(ada, '({x:game.self.x+12,z:game.self.z})');
  await flyTo(bora, { x, z });
  await waitUntil(bora, `game.guide.step.messageKey!=='steps.goToMate'`);
});

await story('twins look alike as long as they are beside each other', async () => {
  const twins = twinStyle(0);
  const own = 'game.kin.style';
  const other = 'game.net.remotes.get(game.party.mates[0].id)?.net.style';
  await bothSee(`${own}===0&&${other}===0`);
  await sendDev(ada, { bond: BOND_STEPS.at(-1) });
  await bothSee(`${own}===${twins}&&${other}===${twins}`);
  await bothSee(`${PIPS}===${BOND_STEPS.length}`);
  await flyTo(bora, THERE);
  await bothSee(`${own}===0`);
});

await story('in each of the activities both pages say what to do, until one of the two ends it', async () => {
  // somebody has to know flowers for the dance
  await sendDev(ada, { set: { site: { ...HERE, sp: 0, q: 6 } } });
  for (const task of JOINT_TASKS) {
    await Promise.all([flyTo(ada, HERE), flyTo(bora, BESIDE)]);
    await sendDev(ada, { joint: task });
    await bothSee(`${hasTask(task)}&&game.guide.step`);
    await Promise.all([checkCard(ada, task, 'Bora'), checkCard(bora, task, 'Ada')]);
    await giveUp(task);
  }
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
