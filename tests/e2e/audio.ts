// Sound engine: visits all scenes and plays all effects in a muted Chrome (--mute-audio) and measures the levels.
// Lets no sound out.
import { readFileSync } from 'node:fs';
import { launch } from '../../scripts/browser.ts';
import { offsetFor, stage } from '../../scripts/stage.ts';
import { PAGE_IS_READY } from './lib/conditions.ts';
import { installMeter, type Level } from './lib/levels.ts';
import { comesTrue, evaluate, sendDev, waitUntil } from './lib/page.ts';
import { limitTime, Report } from './lib/report.ts';
import { openPage } from './lib/test-game.ts';

const MIDDLE_CELL = 17130;
const ENGINE_FILE = 'client/src/audio/engine.ts';

/** Names of all effects: the cases of the method `cue` in the source of the engine. */
function findEffectNames() {
  const source = readFileSync(ENGINE_FILE, 'utf8');
  const start = source.indexOf('cue(name');
  if (start < 0) throw new Error(`no method cue(name) in ${ENGINE_FILE}`);
  return [...new Set([...source.slice(start).matchAll(/case '(\w+)'/g)].map((match) => match[1]!))];
}

limitTime();
const report = new Report();
const effectNames = findEffectNames();
const gameStage = await stage({ TIME_OFFSET: String(offsetFor(1.35, 0.42)) });
const browser = await launch(true);
const { page, errors } = await openPage(
  browser,
  { width: 640, height: 360 },
  { initScript: `localStorage.setItem('colonyte.vol.dev','0.8')` },
);
await page.goto(`${gameStage.url}/?auto=Sound&sound&q=low`);
await waitUntil(page, `${PAGE_IS_READY}&&game.joined&&game.predictor.ready`);
await page.mouse.click(300, 200);
await comesTrue(page, `sound.ctx&&sound.ctx.state==='running'`, 5000);
report.check('the audio context runs', (await evaluate(page, 'sound.ctx?.state')) === 'running');

await installMeter(page);

async function checkScene(name: string, lowestRms: number, highestPeak: number) {
  await page.waitForTimeout(900);
  let level = await evaluate<Level>(page, 'measureLevel(900)');
  // on a computer that has other work to do the sounds take longer to fade in
  for (let again = 0; again < 5 && level.rms < lowestRms; again++) level = await evaluate(page, 'measureLevel(900)');
  const isInRange = level.rms >= lowestRms && level.peak <= highestPeak;
  report.check(name, isInRange, `rms ${level.rms.toFixed(4)}, peak ${level.peak.toFixed(3)}`);
  return level;
}

await sendDev(page, { cell: MIDDLE_CELL, set: { heat: 36, energy: 90 } });
await checkScene('inside the hive', 0.004, 1.2);
await sendDev(page, { tp: [0, 60, -300] });
const flight = await checkScene('flying over the meadow', 0.004, 1.2);
const nature = await evaluate<Level>(page, 'measureLevel(1500,sound.natureBus)');
const wings = await evaluate<Level>(page, 'measureLevel(1500,sound.wingBus)');
report.check(
  'nature stays behind the wings',
  nature.rms < wings.rms * 0.8,
  `${nature.rms.toFixed(4)} < ${wings.rms.toFixed(4)}`,
);
await sendDev(page, { hornet: [0, 0, -5], still: 1 });
const besideHornet = await checkScene('beside a hornet', 0.004, 1.3);
report.check(
  'the hornet can be heard',
  besideHornet.rms > flight.rms * 1.08,
  `${flight.rms.toFixed(4)} → ${besideHornet.rms.toFixed(4)}`,
);
await sendDev(page, { wx: 'rain' });
await page.waitForTimeout(2500);
await checkScene('rain', 0.004, 1.3);

const wrongEffects: string[] = [];
for (const name of effectNames) {
  const { peak } = await evaluate<Level>(page, `(sound.cue('${name}',20),measureLevel(200))`);
  if (!(peak > 0.01)) wrongEffects.push(`${name} is silent`);
  if (peak > 1.4) wrongEffects.push(`${name} is too loud: ${peak.toFixed(2)}`);
}
report.check(
  `${effectNames.length} effects play`,
  effectNames.length > 0 && !wrongEffects.length,
  wrongEffects.join(', '),
);

await evaluate(page, `(async()=>{const store=await import('/src/ui/store.ts');store.change({vol:0})})()`);
await page.waitForTimeout(300);
report.check(
  'the audio context pauses when the sound is off',
  (await evaluate(page, 'sound.ctx.state')) === 'suspended',
);
report.checkConsole(errors);
await browser.close();
await gameStage.close();
report.finish();
