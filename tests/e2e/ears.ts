// Two players who share a pair of earphones: each half of the screen sounds in one ear only, whatever happens in it, and
// the settings change the ears or let both hear everything. Measured in a muted Chrome, lets no sound out.
import assert from 'node:assert/strict';
import type { Frame } from 'playwright-core';
import { halfOf, sitDown } from '../../scripts/halves.ts';
import { offsetFor } from '../../scripts/stage.ts';
import { HAS_JOINED, PAGE_IS_READY, VEIL_IS_GONE } from './lib/conditions.ts';
import { installMeter, type Level, listenWithBothEars } from './lib/levels.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { FIT, TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';

const MIDDLE_CELL = 17130;
/** Quieter than this nobody hears it. */
const AUDIBLE = 0.002;
/** An ear has changed after this time, with a reserve for a computer that has other work to do. */
const CHANGE_MS = 400;
/** The music of the start screen has pauses. */
const MUSIC_MS = 3000;
const IS_PLAYING = `${HAS_JOINED}&&${VEIL_IS_GONE}`;
const WITH_SOUND = ['vol.dev', '2.vol.dev'].map((key) => `localStorage.setItem('colonyte.${key}','0.8')`).join(';');

limitTime();
const report = new Report();
const testGame = await TestGame.start({ TIME_OFFSET: String(offsetFor(1.35, 0.42)) });
const page = await testGame.openPage(
  { width: 1280, height: 720 },
  { initScript: `${sitDown({ knowsTour: true })};${WITH_SOUND}` },
);
let left!: Frame;
let right!: Frame;
const step = report.story('ears', () => [left, right]);

const describe = (levels: Level[]) =>
  levels.map(({ rms, peak }) => `${rms.toFixed(4)} (${peak.toFixed(3)})`).join(', ');

/** Listens to both halves at the same time. */
async function listen(milliseconds = 1200) {
  await page.waitForTimeout(CHANGE_MS);
  const [first, second] = await Promise.all([left, right].map((half) => listenWithBothEars(half, milliseconds)));
  return { first: first!, second: second! };
}

/** Each half sounds in its ear, and the other ear hears nothing at all of it. */
async function soundsInOneEar(ears: { first: 0 | 1; second: 0 | 1 }, milliseconds?: number) {
  const heard = await listen(milliseconds);
  for (const half of ['first', 'second'] as const) {
    const ear = ears[half];
    assert.ok(heard[half][ear].rms > AUDIBLE, `the ${half} player hears nothing: ${describe(heard[half])}`);
    assert.equal(heard[half][1 - ear]!.peak, 0, `the other ear hears the ${half} player: ${describe(heard[half])}`);
  }
}

const isNatureHeard = async (half: Frame) =>
  (await evaluate<Level>(half, 'measureLevel(1000,sound.natureBus)')).rms > AUDIBLE / 4;

/** The pause leads to the page of the settings for two players. */
const openSettings = async () => {
  await page.keyboard.press('Escape');
  await left.click('.pz-ways .pz-wide');
};
const press = (label: string) => left.getByText(label, { exact: true }).click();

await step('as long as nobody plays, one music is for both', async () => {
  await page.goto(`${testGame.stage.url}/couch/?sound&q=low`);
  [left, right] = [await halfOf(page, 1), await halfOf(page, 2)];
  await Promise.all([left, right].map((half) => waitUntil(half, PAGE_IS_READY)));
  await page.mouse.click(20, 700);
  await page.keyboard.press('Shift');
  // the second half has no device yet: its gamepad would let it sound
  await evaluate(right, 'sound.allow()');
  for (const half of [left, right]) {
    await waitUntil(half, `sound.ctx&&sound.ctx.state==='running'`);
    await installMeter(half);
  }
  const nextNote = await evaluate(right, 'sound.music.nextNoteIn');
  const { first, second } = await listen(MUSIC_MS);
  assert.ok(first[0].rms > AUDIBLE && first[1].rms > AUDIBLE, `one ear hears no music: ${describe(first)}`);
  assert.equal(await evaluate(right, 'sound.music.nextNoteIn'), nextNote, 'the music plays twice');
  assert.equal(second[0].peak, 0, 'the second player is heard in the ear of the first one');
});

await step('whoever plays is heard in the ear of their side, and nowhere else', async () => {
  await left.click('.btn.go');
  await waitUntil(left, IS_PLAYING);
  await sendDev(left, { tp: [0, 60, -300], set: FIT });
  await waitUntil(left, 'game.self.mode===0');
  // the second one still looks at the start screen, with the music in an ear of their own
  await soundsInOneEar({ first: 0, second: 1 }, MUSIC_MS);
});

await step('each ear hears the nature around its own bee', async () => {
  await evaluate(right, `document.querySelector('.btn.go').click()`);
  await waitUntil(right, IS_PLAYING);
  await sendDev(right, { cell: MIDDLE_CELL, set: FIT });
  await waitUntil(right, `game.self.age>=${FIT.age}`);
  await soundsInOneEar({ first: 0, second: 1 });
  assert.deepEqual(await Promise.all([left, right].map(isNatureHeard)), [true, true]);
});

await step('the settings try each ear, with the name of who is heard there', async () => {
  await openSettings();
  await press(en.couch.rightEar.replace('{name}', 'Elif'));
  const [own, other] = await listenWithBothEars(left, 500);
  assert.ok(other.peak > 0.02, `the right ear hears nothing of the test: ${describe([own, other])}`);
  await page.waitForTimeout(600);
  await soundsInOneEar({ first: 0, second: 1 });
});

await step('the ears change', async () => {
  await press(en.couch.swapEars);
  await soundsInOneEar({ first: 1, second: 0 });
  await waitUntil(left, `document.querySelector('dialog[open]').textContent.includes('Left ear: Elif')`);
});

await step('the ear goes with the player when the halves change sides', async () => {
  await press(en.couch.swapEars);
  await press(en.couch.swap);
  await soundsInOneEar({ first: 1, second: 0 });
  await press(en.couch.swap);
  await soundsInOneEar({ first: 0, second: 1 });
});

await step('together: both ears hear both players, and nature sounds once', async () => {
  await press(en.couch.earsTogether);
  await sendDev(right, { tp: [60, 60, -300] });
  await waitUntil(right, 'game.self.mode===0');
  const { first, second } = await listen();
  for (const ear of [...first, ...second]) assert.ok(ear.rms > AUDIBLE / 2, describe([...first, ...second]));
  assert.ok(first[0].rms > first[1].rms, `the left player is not heard more on the left: ${describe(first)}`);
  assert.ok(second[1].rms > second[0].rms, `the right player is not heard more on the right: ${describe(second)}`);
  assert.deepEqual(await Promise.all([left, right].map(isNatureHeard)), [true, false]);
});

await step('the choice stays', async () => {
  await page.reload();
  left = await halfOf(page, 1);
  await waitUntil(left, PAGE_IS_READY);
  assert.equal(await evaluate(page, 'couch.ears'), 'together');
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
