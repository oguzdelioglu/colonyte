// Stüdyodan ekran görüntüleri: node scripts/studio-shots.ts isim '{"act":1,...}' [adım] ...

import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
import { collectErrors, launch } from './browser.ts';

const [, , ...args] = process.argv;
const W = Number(process.env.W ?? 1280);
const H = Number(process.env.H ?? 720);
const vite = await createServer({
  configFile: 'vite.config.ts',
  server: { port: 5198, strictPort: true, host: '127.0.0.1' },
  logLevel: 'error',
});
await vite.listen();
const b = await launch();
mkdirSync('.shots', { recursive: true });
try {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const errs = collectErrors(p);
  await p.goto(`http://127.0.0.1:5198/studio.html?bare&q=${process.env.Q ?? 'high'}`);
  await p.waitForFunction('window.ready===true', undefined, { timeout: 90000 }).catch(() => {
    throw new Error(`açılmadı:\n${errs.join('\n')}`);
  });
  await p.evaluate('studio.S.auto=false');
  for (let i = 0; i < args.length; i += 3) {
    const [name, json, steps] = [args[i], args[i + 1] ?? '{}', args[i + 2] ?? '40'];
    await p.evaluate(`Object.assign(studio.S,${json});studio.reset();studio.step(${steps})`);
    await p.screenshot({ path: `.shots/${name}.png` });
    console.log(name, 'kayma', await p.evaluate('studio.slip().toFixed(4)'));
  }
  if (process.env.BENCH) {
    await p.evaluate(`Object.assign(studio.S,{view:'kalabalik'});studio.reset();studio.step(20)`);
    console.log('40 arı', await p.evaluate('studio.bench(60)'));
    await p.screenshot({ path: '.shots/kalabalik.png' });
  }
  if (errs.length) console.log('KONSOL:', errs.slice(0, 6).join('\n'));
} finally {
  await b.close();
  await vite.close();
}
