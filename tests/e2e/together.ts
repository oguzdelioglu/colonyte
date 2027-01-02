// Two players at one screen who do something together: the task that they share from the first seconds on, the strip
// between the halves, and the window with everything that they can do, opened by the key, in the middle of the signal wheel
// and in the pause. Two on different devices are in bond.ts, and the chapters of a story are in adventures.ts. Silent,
// opens no window.
import assert from 'node:assert/strict';
import type { Frame } from 'playwright-core';
import { halfOf, sitDown } from '../../scripts/halves.ts';
import { VirtualPad } from '../../scripts/virtual-pad.ts';
import { ADVENTURE_NAMES } from '../../shared/adventures.ts';
import { COMMON_TASKS, CONTESTS } from '../../shared/joint.ts';
import { RINGS } from '../../shared/rings.ts';
import { HAS_JOINED, hasTask, shows, VEIL_IS_GONE } from './lib/conditions.ts';
import { isMarked, PadPlayer } from './lib/pad-player.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { hoverAt, MEADOW } from './lib/standing.ts';
import { TestGame } from './lib/test-game.ts';
import { en } from './lib/texts.ts';

/** So soon two who sit down together have to see what they can do together. */
const FIRST_TASK_MS = 10_000;

const WINDOW = 'dialog.together-window[open]';
const NO_WINDOW = `!document.querySelector('dialog[open]')&&game.input.enabled`;
const IS_OVER = `game.guide.duty.k!=='relay'&&game.guide.duty.mate===undefined`;
const exists = (selector: string) => `!!document.querySelector(${JSON.stringify(selector)})`;
const isReady = (key: string) => exists(`${WINDOW} [data-key=${key}]:enabled`);
/** The tabs of the window, each with what two players can choose there. */
const TABS = { activities: COMMON_TASKS, adventures: ADVENTURE_NAMES, contests: CONTESTS } as const;
const TAB_NAMES = Object.keys(TABS) as (keyof typeof TABS)[];
const openTab = (tab: keyof typeof TABS) => maya.click(`${WINDOW} .tab[data-k=${tab}]`);

limitTime();
const report = new Report();
const testGame = await TestGame.start();
const page = await testGame.openPage({ width: 1920, height: 1080 }, { initScript: sitDown({ knowsTour: true }) });
await VirtualPad.install(page);
await page.goto(`${testGame.stage.url}/couch/?auto=1&q=low`);
const maya: Frame = await halfOf(page, 1);
const elif = new PadPlayer(await halfOf(page, 2));
const halves = [maya, elif.page];
await elif.plug();
await elif.pad.press(elif.select);
const bothSee = (condition: string) => Promise.all(halves.map((half) => waitUntil(half, condition)));
await bothSee(`${HAS_JOINED}&&${VEIL_IS_GONE}`);
const begunAt = Date.now();

const story = report.story('together', () => halves);

await story('ten seconds after the start both have one task, and the strip between them shows it', async () => {
  await waitUntil(page, exists('.band.together:not([hidden])'));
  const seconds = (Date.now() - begunAt) / 1000;
  assert.ok(seconds * 1000 < FIRST_TASK_MS, `after ${seconds.toFixed(1)} s`);
  const [one, other] = await Promise.all(halves.map((half) => evaluate<string>(half, 'game.guide.duty.k')));
  assert.equal(one, other);
});

await story('the key opens the window, which has everything and says why nothing can begin yet', async () => {
  await page.keyboard.press('KeyJ');
  await waitUntil(maya, shows(`${WINDOW} .tg-why`, en.together.ownNew));
  for (const tab of TAB_NAMES) {
    await openTab(tab);
    const keys = await evaluate<string[]>(
      maya,
      `[...document.querySelectorAll('.tg-card')].map((card)=>card.dataset.key)`,
    );
    assert.deepEqual(keys.sort(), [...TABS[tab]].sort(), tab);
    assert.equal(await evaluate(maya, `document.querySelectorAll('.tg-card:enabled').length`), 0);
  }
  await openTab('activities');
  assert.equal(await evaluate(elif.page, exists(WINDOW)), false, 'the window is in both halves');
});

await story('after the first flight the cards can be chosen, and the key closes the window again', async () => {
  await Promise.all(halves.map((half, index) => hoverAt(half, { ...MEADOW, x: MEADOW.x + 40 * index }, 40)));
  for (const half of halves) await sendDev(half, { taught: 1, duty: 1 });
  await waitUntil(maya, isReady('relay'));
  await waitUntil(maya, `!${exists('.tg-why')}`);
  // on each tab what can begin stands first, and the rest says what it is waiting for. The stories keep their order.
  for (const tab of TAB_NAMES) {
    await openTab(tab);
    const cards = await evaluate<[string, boolean, string][]>(
      maya,
      `[...document.querySelectorAll('.tg-card')].map((card)=>
        [card.dataset.key,card.disabled,card.querySelector('em:not(.best)')?.textContent??''])`,
    );
    const isWaiting = cards.map(([, isDisabled]) => isDisabled);
    if (tab !== 'adventures') assert.deepEqual(isWaiting, [...isWaiting].sort(), cards.join(' | '));
    for (const [key, isDisabled, reason] of cards) assert.equal(!!reason, isDisabled, key);
  }
  await openTab('activities');
  await page.keyboard.press('KeyJ');
  await waitUntil(maya, NO_WINDOW);
});

await story('what one of them chooses begins at once for both, without a question', async () => {
  await page.keyboard.press('KeyJ');
  await waitUntil(maya, isReady('relay'));
  await maya.click('[data-key=relay]');
  await bothSee(hasTask('relay'));
  assert.equal(await evaluate(elif.page, exists('.party.ask')), false);
  await waitUntil(maya, NO_WINDOW);
  await waitUntil(page, shows('.band.together .bd-title', en.tasks.duties.relay.title));
});

await story('the window ends the activity, and the two are back at the task that they share', async () => {
  await page.keyboard.press('KeyJ');
  await waitUntil(maya, exists(`${WINDOW} .tg-why [data-key=end]`));
  await maya.click('[data-key=end]');
  await bothSee(IS_OVER);
  await waitUntil(maya, NO_WINDOW);
  await waitUntil(page, exists('.band.together:not([hidden])'));
});

await story(
  'a gamepad opens the window in the middle of the signal wheel, with the mark on the first card',
  async () => {
    await elif.pad.press('dpadLeft');
    await waitUntil(elif.page, exists('.wheel.stays'));
    await elif.pad.press(elif.select);
    await waitUntil(elif.page, `!${exists('.wheel')}&&${exists(WINDOW)}`);
    await waitUntil(elif.page, isMarked('.tg-card:enabled'));
    await elif.choose('[data-key=relay]:enabled');
    await bothSee(hasTask('relay'));
    await waitUntil(elif.page, NO_WINDOW);
  },
);

await story('the pause leads there as well', async () => {
  await elif.pad.press('menu');
  await elif.choose('.pz-duo');
  await elif.choose(`${WINDOW} [data-key=end]`);
  await bothSee(IS_OVER);
  await waitUntil(elif.page, NO_WINDOW);
});

await story('a contest at one screen: the strip shows how it stands, and then who has won', async () => {
  const strip = (text: string) => shows('.band.together', text);
  await page.keyboard.press('KeyJ');
  await openTab('contests');
  await waitUntil(maya, isReady('ringrace'));
  await maya.click('[data-key=ringrace]');
  await bothSee(hasTask('ringrace'));
  const [x, y, z] = await evaluate<[number, number, number]>(maya, 'game.guide.duty.at');
  for (const [index, half] of halves.entries()) await sendDev(half, { tp: [x + index * 12 - 6, y, z] });
  await bothSee(shows('.countdown.on', '3'));
  await bothSee(`game.guide.duty.part==='fly'`);
  for (let ring = 1; ring <= RINGS.ringrace!; ring++) {
    const place = await evaluate<[number, number, number]>(maya, 'game.guide.duty.at');
    await sendDev(maya, { tp: place.slice(0, 3) });
    if (ring < RINGS.ringrace!) await waitUntil(page, strip(`${ring} : 0`));
  }
  const winner = await evaluate<string>(elif.page, 'game.guide.duty.by??game.party.mates[0].name');
  await waitUntil(page, strip(en.joint.lost.replace('{name}', winner)));
  await bothSee('game.guide.duty.mate===undefined');
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
