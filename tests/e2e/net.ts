// Two browsers see each other; with 120 ms of artificial latency the own bee does not jump.
import type { Page } from 'playwright-core';
import { launch } from '../../scripts/browser.ts';
import { offsetFor, stage } from '../../scripts/stage.ts';
import { Mode } from '../../shared/actions.ts';
import { PAGE_IS_READY } from './lib/conditions.ts';
import { evaluate, sendDev, waitUntil } from './lib/page.ts';
import { Report } from './lib/report.ts';
import { openPage } from './lib/test-game.ts';

const LATENCY_MS = 120;
/** Largest correction of the predicted position that nobody notices. */
const MAX_CORRECTION = 0.05;

declare const game: any;

const report = new Report();
const gameStage = await stage({ TIME_OFFSET: String(offsetFor(1.35, 0.42)) });
const browser = await launch();

async function openPlayer(name: string, latency: number) {
  const { page, errors } = await openPage(browser, { width: 640, height: 360 });
  await page.goto(`${gameStage.url}/?auto=${name}&q=low&lag=${latency}`);
  await waitUntil(page, `${PAGE_IS_READY}&&game.joined&&game.predictor.ready`, 30_000, 'raf');
  return { page, errors };
}

/** Holds a key for a while. */
async function pressFor(page: Page, key: string, milliseconds: number) {
  await page.keyboard.down(key);
  await page.waitForTimeout(milliseconds);
  await page.keyboard.up(key);
}

/** A mixed flight: forward, sprint, turn, climb, brake, sideways, landing. */
async function flyAndLand(page: Page) {
  const { keyboard } = page;
  await keyboard.down('w');
  await page.waitForTimeout(900);
  await keyboard.down('Shift');
  await evaluate(page, 'game.input.yaw=2.4');
  await page.waitForTimeout(900);
  await pressFor(page, 'Space', 400);
  await keyboard.up('Shift');
  await keyboard.up('w');
  await pressFor(page, 'a', 500);
  await evaluate(page, 'game.input.pitch=-1.2');
  await keyboard.down('w');
  // the check "landed and walks" reports a missed landing
  await waitUntil(page, `game.predictor.body.mode===${Mode.walk}`, 9000, 'raf').catch(() => {});
  await keyboard.up('w');
  await page.waitForTimeout(900);
}

const readPrediction = (page: Page) =>
  page.evaluate(() => {
    const { predictor, net, jumps } = game;
    return {
      worst: predictor.worst as number,
      jumps: jumps as number,
      corrections: predictor.corrections as number,
      mode: predictor.body.mode as number,
      roundTrip: net.rtt as number,
      pending: predictor.pending.length as number,
      position: [predictor.body.x, predictor.body.y, predictor.body.z] as [number, number, number],
      kilobytesPerSecond: (net.rate / 1024) as number,
    };
  });

/** Largest change of the speed of another bee from one frame to the next, over 120 frames. */
const measureRoughness = (page: Page, id: number) =>
  page.evaluate(async (beeId) => {
    let lastPosition: number[] | null = null;
    let lastMovement: number[] | null = null;
    let worst = 0;
    for (let frame = 0; frame < 120; frame++) {
      await new Promise(requestAnimationFrame);
      const position: number[] | undefined = game.positions()[beeId];
      if (!position) continue;
      if (lastPosition) {
        const from = lastPosition;
        const movement = position.map((value, axis) => value - from[axis]!);
        if (lastMovement) {
          const before = lastMovement;
          worst = Math.max(worst, Math.hypot(...movement.map((value, axis) => value - before[axis]!)));
        }
        lastMovement = movement;
      }
      lastPosition = position;
    }
    return worst;
  }, id);

try {
  const [delayed, direct] = await Promise.all([openPlayer('Anna', LATENCY_MS), openPlayer('Bella', 0)]);
  const readyToFly = { heat: 36, energy: 100 };
  await sendDev(delayed.page, { tp: [0, 60, -560], set: readyToFly });
  await sendDev(direct.page, { tp: [14, 60, -556], set: readyToFly });
  await delayed.page.waitForTimeout(1200);
  const delayedId = await evaluate<number>(delayed.page, 'game.net.self.id');
  const directId = await evaluate<number>(direct.page, 'game.net.self.id');
  report.check('Anna sees the bee of Bella', await evaluate(delayed.page, `game.net.remotes.has(${directId})`));
  report.check('Bella sees the bee of Anna', await evaluate(direct.page, `game.net.remotes.has(${delayedId})`));

  await evaluate(
    delayed.page,
    'game.input.yaw=Math.PI;game.input.pitch=0;game.predictor.worst=0;game.jumps=0;game.predictor.corrections=0',
  );
  await flyAndLand(delayed.page);
  const prediction = await readPrediction(delayed.page);
  report.check(
    `the prediction stays right with ${LATENCY_MS} ms of latency`,
    prediction.worst < MAX_CORRECTION,
    `largest correction ${prediction.worst.toFixed(4)} units, ${prediction.corrections} corrections, round trip ${prediction.roundTrip.toFixed(0)} ms, ${prediction.pending} pending inputs`,
  );
  report.check('no visible jumps', prediction.jumps === 0, `${prediction.jumps}`);
  report.check('the bee landed and walks', prediction.mode === Mode.walk, `mode ${prediction.mode}`);

  const seen = await evaluate<[number, number, number] | undefined>(direct.page, `game.positions()[${delayedId}]`);
  const [x, y, z] = prediction.position;
  report.check(
    'Bella sees the bee of Anna in the right place',
    !!seen && Math.hypot(seen[0] - x, seen[1] - y, seen[2] - z) < 1.5,
    seen?.map((value) => value.toFixed(1)),
  );

  await evaluate(delayed.page, 'game.predictor.worst=0;game.input.pitch=-0.4');
  await pressFor(delayed.page, 'w', 1500);
  const worstWhileWalking = await evaluate<number>(delayed.page, 'game.predictor.worst');
  report.check(
    'the prediction stays right while walking',
    worstWhileWalking < MAX_CORRECTION,
    worstWhileWalking.toFixed(4),
  );
  const roughness = await measureRoughness(direct.page, delayedId);
  report.check('the other bee moves smoothly', roughness < 1.2, roughness.toFixed(3));
  console.log(`  bandwidth ${prediction.kilobytesPerSecond.toFixed(1)} KB/s`);
  report.checkConsole([...delayed.errors, ...direct.errors].filter((error) => !/GPU stall|ReadPixels/.test(error)));
} finally {
  await browser.close();
  await gameStage.close();
}
report.finish();
