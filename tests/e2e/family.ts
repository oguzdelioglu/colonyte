// A family from its first day to a return after a month: founded at a computer and joined on a phone, its corner on the
// comb with somebody asleep in it, its chat, the goals of the week, the league of families with a report from the start
// page, and two others who become a family with one key each. Then the server starts again with a database in which 30 days
// have passed, and everything is still there. Silent, opens no window.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Page } from 'playwright-core';
import { Mode } from '../../shared/actions.ts';
import { cornerCell, FAMILY_OFFER, pointsForFamilyLevel } from '../../shared/family.ts';
import type { Goal } from '../../shared/goals.ts';
import { HAS_JOINED, inMode, PAGE_IS_READY, shows, showsToast, VEIL_IS_GONE } from './lib/conditions.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, joinFromMenu, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

const TITLE = 'Clover Hill';
const SEAL = { emblem: 1, color: 3 };
/** The server lets a player change a family once in this time. */
const CHANGE_PAUSE_MS = 2200;
/** Points that bring the family from nothing to this level. */
const LEVEL = 3;
const MONTH_S = 30 * 86400;
/** In the middle of a comb, away from the corner. */
const MIDDLE_CELL = 17130;
/** So near to the seal the beds are, with somebody in them who has just got up (cm). */
const BED_REACH = 5;
/** Places in the open meadow, beside each other (cm). */
const HERE = { x: 300, z: 100 };
const BESIDE = { x: 340, z: 100 };
const QUIET_MS = 20_000;
/** A window in which the start page has room for everything. */
const LAPTOP: Screen = { width: 1366, height: 768 };

limitTime(120);
const report = new Report();
const directory = mkdtempSync(join(tmpdir(), 'colonyte-family-'));
const database = join(directory, 'game.db');
process.on('exit', () => rmSync(directory, { recursive: true, force: true }));
const testGame = await TestGame.start({ DB: database });
const { url } = testGame.stage;

async function enter(page: Page, name: string, query = '') {
  await page.goto(`${url}/?auto=${name}&q=low${query}`, { timeout: 30_000 });
  await waitUntil(page, `${PAGE_IS_READY}&&${HAS_JOINED}&&${VEIL_IS_GONE}`, 30_000);
  await sendDev(page, { set: FIT, taught: 1, duty: 'free', cell: MIDDLE_CELL });
  await waitUntil(page, inMode(Mode.walk));
}
async function open(name: string, screen: Screen, query = '') {
  const page = await testGame.openPage(screen);
  page.setDefaultTimeout(6000);
  await enter(page, name, query);
  return page;
}
async function flyTo(page: Page, { x, z }: { x: number; z: number }) {
  const y = await evaluate<number>(page, `game.world.height(${x},${z})+40`);
  await sendDev(page, { tp: [x, y, z], set: FIT });
  await waitUntil(page, `Math.abs(game.self.x-(${x}))<25&&Math.abs(game.self.z-(${z}))<25`);
}

const named = (message: string, name: string) => messagePattern(message, { name });
const isIn = (title: string, members: number) =>
  `game.family.now?.name===${JSON.stringify(title)}&&game.family.now.members.length===${members}`;
/** One of the large announcements has said this. */
const announces = (text: RegExp) =>
  `[...document.querySelectorAll('.fest')].some(({textContent})=>${text}.test(textContent))`;
const isClosed = (page: Page) => waitUntil(page, `!document.querySelector('dialog')&&game.input.enabled`);
const key = (name: string) => `dialog [data-key="${name}"]`;
const openTab = (page: Page, tab: string) => page.click(`dialog .tab[data-k=${tab}]`);
/** How far the bee is from the seal of its family. */
const TO_SEAL = `(()=>{const [x,y,z]=game.world.cell(${cornerCell(0)});return Math.hypot(game.self.x-x,game.self.y-y,game.self.z-z)})()`;

/** The database after a month in which one of them has not played. What the chronicle says has happened meanwhile. */
function letAMonthPass() {
  const db = new DatabaseSync(database);
  db.prepare('UPDATE family_members SET seen=seen-:month,joined=joined-:month').run({ month: MONTH_S });
  db.prepare('UPDATE families SET founded=founded-?,week=week-4').run(MONTH_S);
  // a place in the world is only kept for a moment
  db.exec(`UPDATE players SET data=json_remove(data,'$.meta.at')`);
  db.close();
}

const [ada, bora] = await Promise.all([open('Ada', DESKTOP), open('Bora', PHONE)]);
const pages = () => [ada, bora];
const bothSee = (condition: string, timeout?: number) =>
  Promise.all(pages().map((page) => waitUntil(page, condition, timeout)));
const story = report.story('family', pages);

await story('it is founded in the pause menu, with a name that can be used', async () => {
  await ada.keyboard.press('Escape');
  await ada.getByRole('button', { name: en.family.title, exact: true }).click();
  await ada.getByRole('heading', { name: named(en.family.ofOne, 'Ada') }).waitFor();
  const name = ada.getByLabel(en.family.name, { exact: true });
  const found = ada.getByRole('button', { name: en.family.foundNow });
  await name.fill('www.example.com');
  await found.click();
  await ada.locator('dialog .field.bad').waitFor();
  await ada.locator('dialog').getByText(en.family.newsBadName).waitFor();
  assert.equal(await ada.locator('.toast').count(), 0, 'the window says it, and nothing else');
  await name.fill(TITLE);
  assert.equal(await ada.locator('dialog .field.bad').count(), 0);
  await ada.click(key(`e${SEAL.emblem}`));
  await ada.click(key(`c${SEAL.color}`));
  await ada.waitForTimeout(CHANGE_PAUSE_MS);
  await found.click();
  await waitUntil(ada, isIn(TITLE, 1));
  const { emblem, color, head } = await evaluate<{ emblem: number; color: number; head: number }>(
    ada,
    'game.family.now',
  );
  assert.deepEqual({ emblem, color, head }, { ...SEAL, head: 1 });
});

await story('the window goes on with the invitations, and the one on the phone says yes', async () => {
  await waitUntil(ada, `document.querySelector('dialog').dataset.page==='invite'`);
  const row = ada.locator('dialog li', { hasText: 'Bora' });
  await row.getByText(en.family.atHome).waitFor();
  await row.getByRole('button', { name: en.party.invite }).click();
  await row.getByText(en.party.asked).waitFor();
  const question = bora.locator('.party.ask');
  await question.getByText(named(en.family.invites, 'Ada')).waitFor();
  await question.getByText(TITLE).waitFor();
  await question.getByRole('button', { name: en.party.yes }).tap();
  await bothSee(isIn(TITLE, 2));
  await waitUntil(bora, announces(messagePattern(en.family.cornerNote)), QUIET_MS);
  assert.equal(await bora.locator('.party.ask').count(), 0);
});

await story('a mark leads to the corner, where the seal hangs under the name of the family', async () => {
  await openTab(ada, 'home');
  await ada.getByRole('button', { name: en.family.showCorner }).click();
  await isClosed(ada);
  assert.ok(await evaluate(ada, `game.guide.marks.has('corner')`));
  await sendDev(ada, { cell: cornerCell(0) });
  await waitUntil(ada, `${TO_SEAL}<${BED_REACH}`);
  const [mark] = await evaluate<{ corner: number; emblem: number }[]>(ada, 'game.scene.comb.corners.marks');
  assert.deepEqual([mark?.corner, mark?.emblem], [0, SEAL.emblem]);
  await waitUntil(ada, shows('.nm.kin-home', TITLE));
});

await story('the chat of the family reaches the other one', async () => {
  await ada.keyboard.press('Enter');
  await waitUntil(ada, 'hud.chat.isOpen');
  await ada.getByRole('tab', { name: en.chat.family }).click();
  await ada.locator('.ch-write input').fill('good night');
  await ada.keyboard.press('Enter');
  await waitUntil(ada, '!hud.chat.isOpen');
  await bora.locator('.ch-feed .cl', { hasText: 'good night' }).waitFor();
  assert.equal(await evaluate(bora, 'game.chat.lines.at(-1).ch'), 'family');
});

await story('whoever leaves the game sleeps in the corner', async () => {
  await bora.goto('about:blank');
  await waitUntil(ada, `game.sleepers.list.some(({name})=>name==='Bora')`);
  await waitUntil(ada, shows('.nm.kin-bed', 'Bora'));
  await enter(bora, 'Bora');
  await waitUntil(ada, 'game.sleepers.list.length===0');
});

await story('goals: one of the own, and the one that both of them have', async () => {
  const [first] = await evaluate<Goal[]>(ada, 'game.goals.own');
  await sendDev(ada, { goal: first!.k, times: first!.n });
  await waitUntil(ada, announces(messagePattern(en.goals.reached)), QUIET_MS);
  await ada.keyboard.press('Escape');
  await ada.click('dialog .kin-way');
  await openTab(ada, 'goals');
  assert.equal(await ada.locator('.kin-goals').first().locator('.goal').count(), 3);
  assert.equal(await ada.locator('.kin-goals').first().locator('.goal.on').count(), 1);
  await ada.keyboard.press('Escape');
  await ada.keyboard.press('Escape');
  await isClosed(ada);
  const goal = await evaluate<Goal>(bora, 'game.family.now.goal');
  await sendDev(bora, { goal: goal.k, times: goal.n });
  await bothSee(announces(messagePattern(en.goals.familyReached)), QUIET_MS);
});

await story('two others, who have played side by side, become a family with one key each', async () => {
  const cem = await open('Cem', DESKTOP);
  const defne = await open('Defne', DESKTOP, `&with=${await evaluate<string>(cem, 'session.inv')}`);
  await Promise.all([flyTo(cem, HERE), flyTo(defne, BESIDE)]);
  await waitUntil(cem, 'game.party.mates.length===1');
  await sendDev(cem, { beside: FAMILY_OFFER.home });
  await Promise.all([cem, defne].map((page) => page.locator('.party.ask').getByText(en.family.offer).waitFor()));
  await cem.keyboard.press('KeyY');
  await defne.locator('.party.ask').getByText(named(en.bond.otherReady, 'Cem')).waitFor();
  await cem.locator('.party.ask').getByText(named(en.bond.waiting, 'Defne')).waitFor();
  await defne.keyboard.press('KeyY');
  await Promise.all([cem, defne].map((page) => waitUntil(page, isIn('Cem & Defne', 2))));
  await defne.goto('about:blank');

  // the league on the start page, seen by somebody of another family
  await sendDev(ada, { family: pointsForFamilyLevel(LEVEL) });
  await waitUntil(ada, `game.family.now.level>=${LEVEL}`);
  await cem.setViewportSize(LAPTOP);
  await cem.goto(`${url}/?q=low`);
  await waitUntil(cem, PAGE_IS_READY, 30_000);
  await cem.click('.m-league [data-key=families]');
  await cem.locator('.m-league .lg-info', { hasText: TITLE }).waitFor();
  await cem.click('.m-league .lg-report');
  assert.equal(await cem.locator('.m-league .lg-report').textContent(), en.family.reportSure);
  await cem.click('.m-league .lg-report');
  await cem.locator('.m-league .lg-report', { hasText: en.chat.reported }).waitFor();
  await cem.goto('about:blank');
});

await story('a month later the family is where it was, and a card says what has happened', async () => {
  const before = await evaluate<{ level: number }>(ada, 'game.family.now');
  await Promise.all(pages().map((page) => page.goto('about:blank')));
  await testGame.stage.restart(0, letAMonthPass);
  await enter(bora, 'Bora');
  await ada.setViewportSize(LAPTOP);
  await ada.goto(`${url}/?q=low`);
  await waitUntil(ada, PAGE_IS_READY, 30_000);
  await ada.locator('.m-home', { hasText: TITLE }).getByText(named(en.family.hereNow, 'Bora')).waitFor();
  await joinFromMenu(ada, 'Ada');
  await waitUntil(ada, isIn(TITLE, 2));
  await waitUntil(ada, `${TO_SEAL}<${BED_REACH}`);
  await waitUntil(ada, announces(messagePattern(en.family.whileAway)), QUIET_MS);
  const now = await evaluate<{ level: number; goal: Goal }>(ada, 'game.family.now');
  assert.equal(now.level, before.level);
  assert.equal(now.goal.c, 0, 'the goal is the one of a new week');
});

await story('the chronicle remembers everything, and the phone leaves the family', async () => {
  await bora.getByRole('button', { name: en.controls.pause, exact: true }).tap();
  await bora.getByRole('button', { name: en.family.title, exact: true }).tap();
  await bora.tap('dialog .tab[data-k=chronicle]');
  const chronicle = bora.locator('dialog .fam-day');
  await chronicle.getByText(named(en.family.lineFounded, 'Ada')).waitFor();
  await chronicle.getByText(named(en.family.lineJoined, 'Bora')).waitFor();
  await bora.tap('dialog .tab[data-k=home]');
  const leave = bora.locator(key('leave'));
  await leave.tap();
  assert.equal(await leave.textContent(), en.family.leaveSure);
  await leave.tap();
  await waitUntil(bora, '!game.family.now');
  await bora.getByRole('button', { name: en.family.foundNow }).waitFor();
  await waitUntil(ada, showsToast(named(en.family.lineLeft, 'Bora')));
  await waitUntil(ada, isIn(TITLE, 1));
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
