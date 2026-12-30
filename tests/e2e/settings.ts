// Ayarlar penceresi: her sekme açılır, her ayar gerçekten uygulanır, tuş ataması çalışır, bozuk depo oyunu bozmaz. Sessizdir.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import type { Locator, Page } from 'playwright-core';
import { collectErrors, launch } from '../../scripts/browser.ts';
import { offsetFor, stage } from '../../scripts/stage.ts';
import { Mode } from '../../shared/actions.ts';

setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, 110000).unref();
mkdirSync('.shots', { recursive: true });
const [S, b] = await Promise.all([stage({ TIME_OFFSET: String(offsetFor(1.35, 0.4)) }), launch(true)]);
const all: string[][] = [];
let failed = 0;
let last = Date.now();
const step = async (name: string, f: () => Promise<void>) => {
  try {
    await f();
    console.log(`✔ ${name} (${((Date.now() - last) / 1000).toFixed(1)} sn)`);
  } catch (e) {
    failed++;
    console.log(
      `✖ ${name}: ${String((e as Error).message)
        .split('\n')
        .slice(0, 4)
        .join(' | ')}`,
    );
  }
  last = Date.now();
};
const ev = <T>(p: Page, js: string) => p.evaluate(js) as Promise<T>;
const until = (p: Page, js: string, ms = 9000) => p.waitForFunction(js, undefined, { timeout: ms, polling: 30 });
const dev = (p: Page, o: object) => ev(p, `game.net.send(${JSON.stringify({ t: 'dev', ...o })})`);
const hover = async (p: Page) => {
  const y = await ev<number>(p, 'game.world.height(300,100)+45');
  await dev(p, { set: { heat: 37, energy: 95, hp: 100 }, tp: [300, y, 100] });
  await until(p, `game.self.mode===${Mode.fly}&&Math.abs(game.self.x-300)<20`);
};
const open = async (o: { w: number; h: number; touch?: boolean; store?: string }) => {
  const c = await b.newContext({
    viewport: { width: o.w, height: o.h },
    locale: 'tr-TR',
    hasTouch: !!o.touch,
    isMobile: !!o.touch,
    deviceScaleFactor: o.touch ? 2 : 1,
  });
  const p = await c.newPage();
  all.push(collectErrors(p));
  if (o.store !== undefined)
    await p.addInitScript(
      `if(!sessionStorage.s){sessionStorage.s=1;localStorage.setItem('colonyte.settings',${JSON.stringify(o.store)});localStorage.setItem('colonyte.cam','2')}`,
    );
  await p.goto(`${S.url}/?auto=Deneme&q=${o.touch ? 'low' : 'mid'}`);
  await until(p, 'window.ready===true&&game.joined&&game.self', 30000);
  await hover(p);
  return p;
};
const BAD = '{"dist":99,"fov":"x","shake":3,"keys":["a"],"vol":-4,"quality":"ultra","height":null,"hud":1e9}';
const [D, T, L] = await Promise.all([
  open({ w: 1280, h: 720, store: BAD }),
  open({ w: 390, h: 844, touch: true }),
  open({ w: 844, h: 390, touch: true }),
]);
/** Dokunmatik sayfada fare tıklaması kumandayı masaüstüne çevirir: orada dokunulur. */
const hit = (p: Page, l: Locator) => (p === D ? l.click({ timeout: 6000 }) : l.tap({ timeout: 6000 }));
const settings = async (p: Page) => {
  if (p === D) await p.keyboard.press('KeyP');
  else
    await ev(
      p,
      `document.querySelector('#touch .tb.sm[aria-label="Mola"]').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`,
    );
  await hit(p, p.getByText('Ayarlar', { exact: true }).first());
};
const tab = (p: Page, n: string) => hit(p, p.getByRole('tab', { name: n }));
const set = async (p: Page, label: string, v: number) =>
  p.getByLabel(label, { exact: true }).evaluate((e, v) => {
    (e as HTMLInputElement).value = String(v);
    e.dispatchEvent(new Event('input', { bubbles: true }));
  }, v);
const flip = (p: Page, label: string) => hit(p, p.getByRole('switch', { name: label, exact: true }));

await step('bozuk depo: sınır dışı ve yanlış türdeki değerler ayıklanır', async () => {
  assert.deepEqual(await ev(D, '[game.cam.reach,game.cam.wide,game.shakeOn,game.cam.high]'), [1.9, 1, true, 0]);
  assert.equal(await ev(D, `getComputedStyle(document.documentElement).getPropertyValue('--hz').trim()`), '1.35');
});
await step('beş sekme taşmadan açılır', async () => {
  await Promise.all([settings(D), settings(T), settings(L)]);
  for (const [i, n] of ['Kamera', 'Görüntü', 'Kontrol', 'Ses', 'Arayüz'].entries())
    await Promise.all(
      (
        [
          [D, 'm'],
          [T, 't'],
          [L, 'y'],
        ] as const
      ).map(async ([p, k]) => {
        await tab(p, n);
        await p.waitForTimeout(250);
        const o = await ev<number[]>(
          p,
          `(()=>{const s=document.querySelector('.sheet'),b=s.querySelector('.sbody'),f=s.querySelector('.sfoot').getBoundingClientRect();return [s.scrollWidth-s.clientWidth,b.scrollWidth-b.clientWidth,f.bottom-innerHeight,b.childElementCount]})()`,
        );
        assert.ok(o[0]! <= 1 && o[1]! <= 1 && o[2]! <= 0 && o[3]! > 3, `${k} ${n} ${o}`);
        await p.screenshot({ path: `.shots/ayar-${k}${i}.png` });
      }),
    );
});
await step('kamera: her sürgü anında uygulanır', async () => {
  await tab(D, 'Kamera');
  await D.getByRole('button', { name: 'Varsayılana dön' }).click();
  assert.equal(await ev(D, 'game.cam.reach'), 1);
  const at = () =>
    ev<number[]>(
      D,
      '(()=>{const v=game.pred.view,q=game.project(v.x,v.y,v.z);return [q[0]/game.view.w,q[1]/game.view.h]})()',
    );
  await ev(D, 'game.input.pitch=-.12');
  await D.waitForTimeout(900);
  const a = await at();
  await set(D, 'Omuz kayması', 1);
  await set(D, 'Kamera yüksekliği', 1);
  await D.waitForTimeout(900);
  const c = await at();
  assert.ok(Math.abs(c[0]! - a[0]!) > 0.08, `omuz ${a[0]} → ${c[0]}`);
  assert.ok(c[1]! - a[1]! > 0.04, `yükseklik ${a[1]} → ${c[1]}`);
  assert.ok(c[0]! > 0.12 && c[0]! < 0.88 && c[1]! < 0.92, `kadraj ${c}`);
  await D.screenshot({ path: '.shots/ayar-omuz.png' });
  await flip(D, 'Kamera hareketi');
  assert.deepEqual(await ev(D, '[game.shakeOn,game.cam.bank]'), [false, 0]);
  await D.getByRole('button', { name: 'Varsayılana dön' }).click();
  assert.deepEqual(await ev(D, '[game.shakeOn,game.cam.aside,game.cam.high]'), [true, 0, 0]);
});
await step('görüntü: çözünürlük, gölge ve alan derinliği oyun sürerken değişir', async () => {
  await tab(D, 'Görüntü');
  const w0 = await ev<number>(D, 'game.canvas.width');
  await set(D, 'Çözünürlük', 0.5);
  await until(D, `game.canvas.width<${w0 * 0.6}`);
  await flip(D, 'Alan derinliği');
  await flip(D, 'Ayrıntılı gölge');
  await until(D, 'game.q.dof===0&&game.q.cascades===1');
  await D.waitForTimeout(400);
  await set(D, 'Işık parlaması', 0);
  await set(D, 'Parlaklık', 1.3);
  assert.deepEqual(await ev(D, '[game.fx.bloom,game.fx.light]'), [0, 1.3]);
  assert.equal(await ev(D, 'checkPrograms().length??0'), 0);
  await flip(D, 'Ölçer');
  await until(D, `/fps/.test(document.querySelector('.fpsm').textContent)`);
  await D.getByRole('radio', { name: '30' }).click();
  await D.waitForTimeout(1300);
  const f = await ev<number>(D, `parseInt(document.querySelector('.fpsm').textContent)`);
  assert.ok(f <= 33, `sınır 30, ölçülen ${f}`);
  assert.equal(await D.locator('.reload').isVisible(), false);
  await set(D, 'Çimen yoğunluğu', 0.4);
  assert.equal(await D.locator('.reload').isVisible(), true);
  await D.screenshot({ path: '.shots/ayar-goruntu.png' });
  await D.getByRole('button', { name: 'Varsayılana dön' }).click();
  await until(D, `game.canvas.width===${w0}&&game.q.dof>0&&game.q.cascades>1`);
  assert.equal(await D.locator('.reload').isVisible(), false);
});
await step('tuş ataması: yeni tuş çalışır, göstergeler ve çakışma güncellenir', async () => {
  await tab(D, 'Kontrol');
  const key = (n: string) => D.getByRole('button', { name: new RegExp(`^${n}: `) });
  await key('Atıl, sıyrıl').click();
  await D.waitForTimeout(120);
  await D.keyboard.press('KeyE');
  assert.equal(await key('Atıl, sıyrıl').textContent(), 'E');
  assert.equal(await key('Bağlama göre iş yap').textContent(), 'V');
  await key('Titreyip ısın').click();
  await D.waitForTimeout(120);
  await D.keyboard.press('Escape');
  assert.equal(await key('Titreyip ısın').textContent(), 'R');
  await key('İleri').click();
  await D.waitForTimeout(120);
  await D.keyboard.press('KeyI');
  await D.screenshot({ path: '.shots/ayar-tus.png' });
  await D.keyboard.press('Escape');
  await D.keyboard.press('Escape');
  await until(D, 'game.input.enabled', 4000);
  await D.keyboard.down('KeyI');
  await until(D, 'game.input.fwd===1');
  await D.keyboard.up('KeyI');
  await D.keyboard.down('KeyW');
  await D.waitForTimeout(120);
  assert.equal(await ev(D, 'game.input.fwd'), 0);
  await D.keyboard.up('KeyW');
  await D.keyboard.press('KeyE');
  await until(D, 'game.pred.body.dash>0', 3000);
  await settings(D);
  await tab(D, 'Kontrol');
  await D.getByRole('button', { name: 'Varsayılana dön' }).click();
  assert.equal(await key('Atıl, sıyrıl').textContent(), 'V');
});
await step('arayüz: gizlenen gösterge gider, büyüyen ekrandan taşmaz', async () => {
  await tab(D, 'Arayüz');
  await D.getByRole('button', { name: 'Varsayılana dön' }).click();
  const w = () => ev<number>(D, `document.querySelector('.duty').getBoundingClientRect().width`);
  const a = await w();
  await set(D, 'Gösterge boyu', 1.35);
  assert.ok((await w()) > a * 1.25);
  await flip(D, 'Pusula');
  assert.equal(await D.locator('.compass').isVisible(), false);
  await flip(D, 'Dünya işaretleri');
  await until(D, `!document.querySelector('#hud .mk')`);
  await D.screenshot({ path: '.shots/ayar-arayuz.png' });
  await D.getByRole('button', { name: 'Varsayılana dön' }).click();
  await D.getByRole('radio', { name: 'English' }).click();
  assert.ok(await D.getByRole('tab', { name: 'Graphics' }).isVisible());
  await D.getByRole('radio', { name: 'Türkçe' }).click();
});
await step('dokunmatik: solak düzende düğmeler solda, çubuk sağda', async () => {
  await tab(T, 'Kontrol');
  await flip(T, 'Solak düzen');
  await set(T, 'Düğme boyu', 1.2);
  for (let i = 0; i < 3 && (await T.locator('dialog').count()); i++) {
    await T.keyboard.press('Escape');
    await T.waitForTimeout(150);
  }
  await until(T, 'game.input.enabled');
  const x = await ev<number>(
    T,
    `(()=>{const r=document.querySelector('#touch .tb.big:not([hidden])').getBoundingClientRect();return r.left+r.width/2})()`,
  );
  assert.ok(x < 195, `düğme ${x}`);
  const C = await T.context().newCDPSession(T);
  await C.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: 320, y: 600 }] });
  await C.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: 320, y: 550 }] });
  await until(T, 'game.input.fwd>.5', 3000);
  await T.screenshot({ path: '.shots/ayar-solak.png' });
  await C.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
});
await step('konsolda hata yok', async () => {
  assert.deepEqual(all.flat(), []);
});
await b.close();
await S.close();
console.log(failed ? `${failed} başarısız` : 'ayarlar tamam');
process.exit(failed ? 1 : 0);
