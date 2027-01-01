// One press for one work: how the page shows that a flower gives something, that it is empty, that the load is full and
// that all of it is stored in the hive. And how a friend of the party who is too cold to fly is warmed. Silent, opens no
// window.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { Hint, type Load, type LoadEnd } from '../../shared/actions.ts';
import { HAS_JOINED, PAGE_IS_READY, shows, showsToast, VEIL_IS_GONE } from './lib/conditions.ts';
import { evaluate, holdKey, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { cellAt, IN_THE_AIR, MEADOW, standAt, standOnCell, standOnFlower } from './lib/standing.ts';
import { DESKTOP, PHONE, type Screen, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

/** The ring may tremble by this share when the server corrects the page, but it never goes back. */
const TREMBLE = 0.03;
/** Fewer sips than this cannot be seen as a stream. */
const SIPS = 3;
/** Friends who warm each other stand this close (cm). */
const SIDE_BY_SIDE = 2.6;

limitTime();
const report = new Report();
const testGame = await TestGame.start();

/** What the page has shown since the work began. */
interface Seen {
  /** How far the ring got, and how far it ever went back. */
  highest: number;
  back: number;
  /** The full ring with the check mark was there. */
  isFull: boolean;
  /** Drops on the way between the bee and the gauges. */
  sips: number;
  ends: { k: Load; e: LoadEnd; more?: 1 }[];
}
/** Runs in the page: looks at every picture. */
const WATCH = `window.watchWork=()=>{
  const seen=window.seen={highest:0,back:0,isFull:false,sips:0,ends:[]};
  const prompt=document.querySelector('.prompt');
  const ring=prompt.querySelector('.ring');
  const look=()=>{
    if(window.seen!==seen)return;
    seen.isFull||=prompt.classList.contains('done');
    if(!seen.isFull&&!prompt.hidden){
      const filled=Number(ring.style.getPropertyValue('--v'));
      seen.back=Math.max(seen.back,seen.highest-filled);
      seen.highest=Math.max(seen.highest,filled);
    }
    requestAnimationFrame(look);
  };
  look();
};
watchWork();
game.net.listen('load',(end)=>seen.ends.push(end));
new MutationObserver((changes)=>{for(const {addedNodes} of changes)seen.sips+=addedNodes.length})
  .observe(document.querySelector('.sips'),{childList:true});`;
const HAS_ENDED = 'seen.ends.some(({more})=>!more)';

/** Holds the key until the work has ended by itself. */
async function workToTheEnd(page: Page, isOver = HAS_ENDED): Promise<Seen> {
  await evaluate(page, 'watchWork()');
  await holdKey(page, 'KeyE', `${isOver}&&seen.isFull`);
  const seen = await evaluate<Seen>(page, 'seen');
  assert.ok(seen.back <= TREMBLE, `the ring went back by ${seen.back}`);
  return seen;
}

async function open(name: string, screen: Screen, query = '') {
  const page = await testGame.openPage(screen);
  await page.goto(`${testGame.stage.url}/?auto=${name}&q=low${query}`);
  await waitUntil(page, `${PAGE_IS_READY}&&${HAS_JOINED}&&${VEIL_IS_GONE}`);
  await sendDev(page, { taught: 1, clear: 1, duty: 'free', wx: 'clear' });
  await evaluate(page, WATCH);
  return page;
}
const ada = await open('Ada', DESKTOP);
const bora = await open('Bora', PHONE, `&with=${await evaluate<string>(ada, 'session.inv')}`);
const step = (name: string, action: () => Promise<void>) => report.step(name, action, () => [ada, bora]);

await step('one press empties a flower: the ring fills, sips fly to the gauges, and the end is told', async () => {
  await standOnFlower(ada, { nectar: 6, pollen: 5 });
  const { highest, sips, ends } = await workToTheEnd(ada);
  assert.equal(ends.at(-1)?.e, 'empty', JSON.stringify(ends));
  assert.ok(highest > 0.9, `the ring was filled by ${highest}`);
  assert.ok(sips >= SIPS, `${sips} sips`);
  await waitUntil(ada, shows('.grade', en.load.empty));
});

await step('the next flower shines, and the bee takes off at once', async () => {
  await waitUntil(ada, `game.guide.wayOn.flower>=0&&${shows('.prompt', en.load.next)}`);
  await ada.keyboard.press('Space', { delay: 60 });
  await waitUntil(ada, IN_THE_AIR);
  assert.equal(
    await evaluate(ada, `document.querySelector('.flight').hidden`),
    true,
    'there was something to wait for',
  );
});

await step('a full load is told as well, and the way leads home', async () => {
  await standOnFlower(ada, { nectar: 10, pollen: 8, which: 0.6 }, { nectar: 0.97, pollen: 0.9 });
  const { ends } = await workToTheEnd(ada);
  assert.ok(
    ends.every(({ e: end }) => end === 'full'),
    JSON.stringify(ends),
  );
  await waitUntil(ada, `${shows('.prompt', en.load.home)}&&${shows('.prompt', en.load.fullBoth)}`);
  await waitUntil(ada, `document.querySelector('.mk.hive.due')`);
});

await step('in the hive one press stores the nectar and the pollen', async () => {
  // the middle of the comb, where bees store something
  await standOnCell(ada, cellAt(2, 58, 30), { nectar: 0.5, pollen: 0.4 });
  await waitUntil(ada, `[${Hint.storeNectar},${Hint.storePollen}].includes(game.self.hint)`);
  const { sips, ends } = await workToTheEnd(ada, 'seen.ends.length>1');
  assert.deepEqual(ends.map(({ k: load, e: end }) => `${load} ${end}`).sort(), ['nectar stored', 'pollen stored']);
  assert.ok(sips >= SIPS, `${sips} sips`);
  await waitUntil(ada, 'game.self.nectar<.02&&game.self.pollen<.02');
});

await step('without moving pictures nothing flies, and the end is told all the same', async () => {
  await ada.emulateMedia({ reducedMotion: 'reduce' });
  await standOnFlower(ada, { nectar: 6, pollen: 5, which: 0.8 });
  const { sips } = await workToTheEnd(ada);
  assert.equal(sips, 0);
  await waitUntil(ada, shows('.grade', en.load.empty));
  await ada.emulateMedia({ reducedMotion: null });
});

await step('a friend who is too cold to fly is offered with the name, and marked in the list', async () => {
  await standAt(ada, MEADOW);
  await standAt(bora, { x: MEADOW.x + SIDE_BY_SIDE, z: MEADOW.z });
  await sendDev(bora, { set: { heat: 12 } });
  await waitUntil(
    ada,
    `game.self.hint===${Hint.warm}&&${shows('.prompt', messagePattern(en.work.warm, { name: 'Bora' }))}`,
  );
  await waitUntil(ada, shows('.party .pm.chill', en.party.cold));
});

await step('one press warms the friend: both are told, and the friend takes off at once', async () => {
  await ada.keyboard.down('KeyE');
  await waitUntil(bora, showsToast(messagePattern(en.notices.warmsYou, { name: 'Ada' })));
  await waitUntil(ada, showsToast(messagePattern(en.notices.youWarmed, { name: 'Bora' })));
  await ada.keyboard.up('KeyE');
  await waitUntil(bora, showsToast(messagePattern(en.notices.warmedYou, { name: 'Ada' })));
  await bora.keyboard.press('Space', { delay: 60 });
  await waitUntil(bora, IN_THE_AIR);
  assert.equal(
    await evaluate(bora, `document.querySelector('.flight').hidden`),
    true,
    'there was something to wait for',
  );
  await waitUntil(ada, `!document.querySelector('.party .pm.chill')`);
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
