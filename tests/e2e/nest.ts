// The nest of the hornets: every prey is fed to the larvae and pays, the card of the task is ready for the next prey, and
// with enough of them a storey more is finished, which the hornets see in the log and in the panel. Silent, opens no window.
import assert from 'node:assert/strict';
import { offsetFor } from '../../scripts/stage.ts';
import { Mode } from '../../shared/actions.ts';
import { Kind } from '../../shared/constants.ts';
import { PLAYER_PREY, STOREYS } from '../../shared/nest.ts';
import { NEST } from '../../shared/world.ts';
import { announces, hasTask, inMode, PAGE_IS_READY, shows, VEIL_IS_GONE } from './lib/conditions.ts';
import { evaluate, holdKey, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { DESKTOP, FIT, TestGame } from './lib/test-game.ts';
import { en, messagePattern } from './lib/texts.ts';

/** In spring, when the nest has one storey and its first workers fly. */
const SPRING = 0.7;
const NOON = 0.45;
/** In the log, in front of the paper comb, where the larvae are in reach (cm along its axis and above the middle). */
const AT_LARVAE = { along: -14, above: 11 };
const IS_DONE = `document.querySelector('.duty').classList.contains('ok')`;

limitTime(80);
const report = new Report();
const testGame = await TestGame.start({ TIME_OFFSET: String(offsetFor(SPRING, NOON)) });
const page = await testGame.openPage(DESKTOP);
await page.goto(`${testGame.stage.url}/?auto=Vespa&kind=${Kind.hornet}&q=low`);
await waitUntil(page, `${PAGE_IS_READY}&&game.joined&&game.self&&${VEIL_IS_GONE}`, 30_000);
await sendDev(page, { taught: 1, duty: 'free', wx: 'clear', set: FIT });

const story = report.story('nest', () => [page]);

/** The hornet has caught something, and her card says so. */
async function bringPrey() {
  await sendDev(page, { duty: 'nestfood', set: { ...FIT, prey: 1 } });
  await waitUntil(page, `${hasTask('nestfood')}&&!${IS_DONE}&&!${shows('.duty p', en.notices.done)}`);
}
/** Lands on the comb and feeds the prey to the larvae, until the card says that the task is done. */
async function feedLarvae() {
  const nestY = await evaluate<number>(page, 'game.world.nestY');
  const { along, above } = AT_LARVAE;
  await sendDev(page, { tp: [NEST.x + NEST.ax * along, nestY + NEST.ay * along + above, NEST.z + NEST.az * along] });
  await waitUntil(page, inMode(Mode.walk));
  await holdKey(page, 'KeyE', IS_DONE, 12_000);
}

await story('it has one storey, which the line below the gauges says', async () => {
  await waitUntil(page, 'session.colony.storey===1&&game.scene.nest.storey===1');
  await waitUntil(page, shows('#hud', messagePattern(en.status.nestLine, { n: 1 })));
});

await story('a prey is fed to the larvae, and the nest grows by it', async () => {
  const growth = await evaluate<number>(page, 'session.colony.growth');
  await bringPrey();
  await feedLarvae();
  await waitUntil(page, `session.colony.growth>${growth}||session.colony.storey>1`);
});

await story('the card starts anew when the next task begins with the same instruction', async () => {
  await bringPrey();
  await feedLarvae();
  await bringPrey();
});

await story('with enough prey the next storey is finished', async () => {
  const storey = await evaluate<number>(page, 'session.colony.storey');
  await sendDev(page, { prey: Math.ceil((STOREYS[storey]! - STOREYS[storey - 1]!) / PLAYER_PREY) });
  await waitUntil(page, announces(messagePattern(en.play.nestStorey, { n: storey + 1 })), 20_000);
  await waitUntil(page, `game.scene.nest.storey>=${storey + 1}`);
  await page.keyboard.press('Tab');
  const facts = page.locator('.board').getByRole('region', { name: en.status.nest });
  await facts.getByText(new RegExp(`[${storey + 1}-${STOREYS.length}] / ${STOREYS.length}`)).waitFor();
  assert.equal(await facts.getByText(en.status.nestNote).count(), 1);
});

report.checkConsole(testGame.consoleErrors());
await testGame.close();
report.finish();
