// The swarm: a crowded hive raises young queens, and a player feeds one of them. The bees pour out and hang around the old
// queen beside the entrance. She flies on while somebody is beside her, waits when she is alone, and without her all of
// them come home. Silent, opens no window.
import assert from 'node:assert/strict';
import { offsetFor } from '../../scripts/stage.ts';
import { Mode } from '../../shared/actions.ts';
import { Cell } from '../../shared/comb.ts';
import { inMode, shows, showsToast } from './lib/conditions.ts';
import { evaluate, holdKey, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

/** A sunny morning in spring. */
const SPRING = 0.8;
const MORNING = 0.34;
/** From this mood on young queens are raised; with a full one the swarm would leave by itself. */
const CROWDED = 0.6;
const MIDDLE_CELL = 17130;
/** All come out, sit down around the queen, and take a rest. */
const GATHERING_MS = 30_000;
const DEPARTURE_MS = 30_000;
/** The player beside the queen, and far away from her (cm). */
const BESIDE = [-10, 20, 20];
const FAR = [0, 60, 600];
const ESCORT_MS = 400;

limitTime(115);
const report = new Report();
const testGame = await TestGame.start({ TIME_OFFSET: String(offsetFor(SPRING, MORNING)) });
const page = await testGame.openFitPlayer(DESKTOP);
await sendDev(page, { taught: 1, duty: 'free', wx: 'clear', cell: MIDDLE_CELL });
await waitUntil(page, inMode(Mode.walk));
await evaluate(page, `window.way=0;game.net.listen('event',({k,n})=>{if(k==='exodus')window.way=n})`);

const story = report.story('swarm', () => [page]);
const queenCells = `[...game.net.comb].filter(value=>(value&15)===${Cell.queen})`;
const note = (text: string | RegExp) => shows('.evt .d', text);
/** Flies to a place beside the queen, wherever she is. */
const flyBeside = ([x, y, z]: number[]) => `(()=>{
  const queen=game.seen(game.swarm.queenId);
  if(queen)game.net.send({t:'dev',tp:[queen.x+(${x}),queen.y+(${y}),queen.z+(${z})],set:${JSON.stringify(FIT)}})
})()`;

await story('a crowded hive raises young queens, which everybody is told', async () => {
  await sendDev(page, { hive: { mood: CROWDED } });
  await waitUntil(page, `${queenCells}.length>0`);
  await waitUntil(page, showsToast(en.notices.queensGrow));
  await page.keyboard.press('Tab');
  await page.locator('.board').getByText(messagePattern(en.status.queensGrow)).waitFor();
  await page.keyboard.press('Tab');
});

await story('royal jelly that is brought to one of them helps', async () => {
  await sendDev(page, { duty: 'royal', set: { ...FIT, jelly: 1 } });
  await waitUntil(page, `game.guide.duty.k==='royal'&&game.guide.step?.cell!==undefined`);
  await sendDev(page, { cell: await evaluate<number>(page, 'game.guide.step.cell') });
  await waitUntil(page, 'game.guide.far<4');
  await holdKey(page, 'KeyE', 'game.guide.duty.n>=1', 12_000);
});

await story('the bees pour out of the entrance and hang around their queen', async () => {
  const [x, y, z] = await evaluate<number[]>(page, 'game.world.gate(70)');
  await sendDev(page, { tp: [x! + 20, y! + 24, z! + 30], duty: 'free', event: 'exodus' });
  await waitUntil(page, shows('.evt .a', en.tasks.events.exodus.title));
  await waitUntil(page, note(en.play.swarmGathers));
  assert.ok(await evaluate(page, `game.guide.marks.has('event')`));
  await waitUntil(page, 'game.swarm.seat&&game.scene.swarm.share>.9', GATHERING_MS);
  await waitUntil(page, 'game.scene.swarm.settled>.5', GATHERING_MS);
});

await story('with an escort the queen flies on', async () => {
  await waitUntil(page, `game.swarm.stage==='flying'`, DEPARTURE_MS);
  await evaluate(page, `window.escort=setInterval(()=>${flyBeside(BESIDE)},${ESCORT_MS})`);
  await waitUntil(page, 'window.way>=6', 20_000);
  await waitUntil(page, note(messagePattern(en.play.swarmHealth)));
  assert.equal(await evaluate(page, 'game.scene.swarm.settled'), 0, 'nobody is left on the bark');
});

await story('alone she waits in the air', async () => {
  await evaluate(page, 'clearInterval(window.escort)');
  await evaluate(page, flyBeside(FAR));
  await waitUntil(page, note(en.play.swarmWaits));
  const way = await evaluate<number>(page, 'window.way');
  await page.waitForTimeout(1500);
  assert.ok((await evaluate<number>(page, 'window.way')) <= way + 1, 'she has flown on');
});

await story('when she dies, her bees fly home', async () => {
  await sendDev(page, { hive: { orphaned: 1 } });
  await waitUntil(page, showsToast(en.play.swarmLost));
  await waitUntil(page, `!document.querySelector('.evt').checkVisibility()`);
  await waitUntil(page, 'game.scene.swarm.share<.1', 20_000);
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
