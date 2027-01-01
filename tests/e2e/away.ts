// Players who are away: the game asks, any sign of life is an answer, and without one the bee goes to rest and comes
// back with the same life. The server of this test asks after 6 seconds and waits 6 more. Silent, opens no window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { Mode } from '../../shared/actions.ts';
import { HAS_JOINED, inMode, VEIL_IS_GONE } from './lib/conditions.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, PHONE, TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';

const IS_ASKED = `!!document.querySelector('.still-there:not(.out)')`;
const IS_NOT_ASKED = `!document.querySelector('.still-there')`;
/** Without an answer the question ends too, and the bee goes to rest. */
const IS_ANSWERED = `${IS_NOT_ASKED}&&!document.querySelector('.rest')`;
const MIDDLE_CELL = 17130;

limitTime();
const report = new Report();
const testGame = await TestGame.start({ AWAY_LIMIT: '12' });

const asked = (page: Page) => waitUntil(page, IS_ASKED);
const answered = (page: Page) => waitUntil(page, IS_ANSWERED);

const [computer, phone, mourner] = await Promise.all([
  testGame.openFitPlayer(DESKTOP),
  testGame.openFitPlayer(PHONE),
  testGame.openFitPlayer(DESKTOP),
]);

await Promise.all([
  report.step('mouse and key are answers, also above the pause window, which stays as it was', async () => {
    await asked(computer);
    assert.match(await computer.title(), /still there/);
    await computer.mouse.move(100, 100);
    await computer.mouse.move(320, 260, { steps: 8 });
    await answered(computer);
    assert.doesNotMatch(await computer.title(), /still there/);
    assert.equal(await evaluate(computer, `document.querySelectorAll('dialog').length`), 0);
    await computer.keyboard.press('Escape');
    await computer.locator('dialog.pause').waitFor();
    await asked(computer);
    await computer.keyboard.press('Escape');
    await answered(computer);
    assert.equal(await computer.locator('dialog.pause').count(), 1);
  }),

  report.step('a touch is an answer; without one the bee rests and wakes up in the same life', async () => {
    await asked(phone);
    await phone.touchscreen.tap(200, 700);
    await answered(phone);
    // a bee that has never left its cell would be born again
    await sendDev(phone, { cell: MIDDLE_CELL });
    await waitUntil(phone, inMode(Mode.walk));
    const age = await evaluate<number>(phone, 'game.self.age');
    const token = await evaluate<string>(phone, 'session.token');
    await asked(phone);
    await phone.locator('.rest').waitFor();
    assert.match((await phone.locator('.rest').textContent())!, new RegExp(en.away.nothingLost));
    assert.match(await phone.title(), /asleep/);
    await phone.tap('.rest .go');
    await waitUntil(phone, `${HAS_JOINED}&&${VEIL_IS_GONE}`);
    assert.equal(await evaluate(phone, 'session.token'), token);
    const ageNow = await evaluate<number>(phone, 'game.self.age');
    assert.ok(Math.abs(ageNow - age) < 1, `${age} became ${ageNow}`);
  }),

  report.step('the life card stays open without a question, and a new life begins from it', async () => {
    await sendDev(mourner, { kill: 'hornet' });
    await mourner.locator('.finale').waitFor();
    await mourner.waitForTimeout(14_500);
    assert.equal(await evaluate(mourner, IS_NOT_ASKED), true);
    assert.equal(await mourner.locator('.rest').count(), 0);
    await mourner.click('.finale .btn.go');
    await waitUntil(mourner, `${HAS_JOINED}&&game.self.hp>0&&game.self.age<2&&${VEIL_IS_GONE}`);
  }),
]);

assert.deepEqual(testGame.consoleErrors(), []);
await testGame.close();
report.finish();
