// Serbest kamera: dünyanın istenen yerinden ekran görüntüsü alır (arayüz gizli). Cisim ve malzeme incelemesi için.
// node scripts/eye.ts sayfa sütun "ad|x,y,z|hx,hy,hz" ...   y '+12' yazılırsa araziden yükseklik. Ortam: Q, W, H, SEASON, DAY, WEATHER (0..1 yağmur)

import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { collectErrors, launch } from './browser.ts';
import { offsetFor, stage } from './stage.ts';

const [, , page = 'eye', cols = '3', ...views] = process.argv;
mkdirSync('.shots', { recursive: true });
setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, 80000).unref();
const [S, b] = await Promise.all([
  stage({ TIME_OFFSET: String(offsetFor(Number(process.env.SEASON ?? 1.3), Number(process.env.DAY ?? 0.42))) }),
  launch(),
]);
const names: string[] = [];
try {
  const p = await b.newPage({
    viewport: { width: Number(process.env.W ?? 900), height: Number(process.env.H ?? 560) },
  });
  const errs = collectErrors(p);
  await p.goto(`${S.url}/?auto=Deneme&manual&q=${process.env.Q ?? 'high'}`);
  await p.waitForFunction('window.ready===true&&game.joined&&game.net.self', undefined, { timeout: 30000 });
  await p.addStyleTag({ content: 'body>*:not(#c){visibility:hidden!important}' });
  for (const v of views) {
    const [name, a, t] = v.split('|') as [string, string, string];
    names.push(name);
    await p.evaluate(
      async ([a, t]) => {
        const G = (window as any).game;
        const W = G.world;
        const rd = (s: string) => {
          const q = s!.split(',');
          const x = +q[0]!;
          const z = +q[2]!;
          return [x, q[1]!.startsWith('+') ? W.height(x, z) + +q[1]!.slice(1) : +q[1]!, z];
        };
        const P = rd(a!);
        const T = rd(t!);
        const l = Math.hypot(T[0]! - P[0]!, T[1]! - P[1]!, T[2]! - P[2]!);
        const c = G.cam.cam;
        G.cam.update = () => {
          c.pos.set(P[0], P[1], P[2]);
          c.fwd.set((T[0]! - P[0]!) / l, (T[1]! - P[1]!) / l, (T[2]! - P[2]!) / l);
          c.up.set(0, 1, 0);
          c.fov = 0.8;
          c.near = 0.08;
          c.focus = l;
        };
        const real = G.pred.view;
        for (let i = 0; i < 14; i++) {
          const k = [real.x, real.y, real.z];
          real.x = P[0];
          real.y = P[1];
          real.z = P[2];
          G.pred.ready = false;
          G.frame(0.033);
          real.x = k[0];
          real.y = k[1];
          real.z = k[2];
          await new Promise((r) => setTimeout(r, 8));
        }
      },
      [a, t],
    );
    await p.screenshot({ path: `.shots/${name}.png` });
  }
  if (errs.length) console.log('KONSOL', [...new Set(errs)].slice(0, 5).join('\n'));
} catch (e) {
  console.log(String((e as Error).message).slice(0, 2000));
  process.exitCode = 1;
} finally {
  await b.close();
  await S.close();
}
spawnSync('node', ['scripts/sheet.ts', page, cols, ...names], { stdio: 'inherit' });
process.exit();
