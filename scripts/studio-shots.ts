// Screenshots of the bee studio.
// node scripts/studio-shots.ts <name> '{"act":1,…}' [steps] …
// Environment: W, H (size), Q (quality), BENCH=1 (also measures 40 bees)
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
import { collectErrors, launch } from './browser.ts';

const PORT = 5198;
const DEFAULT_STEPS = '40';
/** Value of the studio setting `view` that shows 40 bees at once. */
const CROWD_VIEW = 'kalabalik';

const args = process.argv.slice(2);
const viewport = { width: Number(process.env.W ?? 1280), height: Number(process.env.H ?? 720) };
const vite = await createServer({
  configFile: 'vite.config.ts',
  server: { port: PORT, strictPort: true, host: '127.0.0.1' },
  logLevel: 'error',
});
await vite.listen();
const browser = await launch();
mkdirSync('.shots', { recursive: true });
try {
  const page = await browser.newPage({ viewport });
  const errors = collectErrors(page);
  await page.goto(`http://127.0.0.1:${PORT}/studio.html?bare&q=${process.env.Q ?? 'high'}`);
  await page.waitForFunction('window.ready===true', undefined, { timeout: 90000 }).catch(() => {
    throw new Error(`the studio did not open:\n${errors.join('\n')}`);
  });
  await page.evaluate('studio.S.auto=false');
  for (let i = 0; i < args.length; i += 3) {
    const name = args[i];
    const settings = args[i + 1] ?? '{}';
    const steps = args[i + 2] ?? DEFAULT_STEPS;
    await page.evaluate(`Object.assign(studio.S,${settings});studio.reset();studio.step(${steps})`);
    await page.screenshot({ path: `.shots/${name}.png` });
    console.log(name, 'slip of the feet', await page.evaluate('studio.slip().toFixed(4)'));
  }
  if (process.env.BENCH) {
    await page.evaluate(`Object.assign(studio.S,{view:'${CROWD_VIEW}'});studio.reset();studio.step(20)`);
    console.log('40 bees', await page.evaluate('studio.bench(60)'));
    await page.screenshot({ path: '.shots/crowd.png' });
  }
  if (errors.length) console.log('console:', errors.slice(0, 6).join('\n'));
} finally {
  await browser.close();
  await vite.close();
}
