// DIST=1: vite yerine sunucunun kendisinden, derlenmiş sürümle. NET=1: Ada yerel ağ, Bora Tailscale adresinden girer.
// Uçtan uca: iki gerçek tarayıcı oturumu gerçek tuş ve tıklamalarla menüden yeniden doğuma kadar oynar. Sessizdir.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import type { BrowserContext, Page } from 'playwright-core';
import { collectErrors, launch } from '../../scripts/browser.ts';
import { offsetFor, stage } from '../../scripts/stage.ts';
import { addresses } from '../../server/net.ts';
import { Hint, Mode } from '../../shared/actions.ts';

const LIMIT = 100;
const T0 = Date.now();
setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, LIMIT * 1000).unref();
mkdirSync('.shots', { recursive: true });
const NET = process.env.NET ? addresses() : [];
const S = await stage({
  TIME_OFFSET: String(offsetFor(1.35, 0.4)),
  ...(NET.length ? { HOST: '0.0.0.0', LAN: '1' } : {}),
});
const b = await launch(true);
const errs: string[][] = [];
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
    for (const p of [A, B])
      if (p)
        console.log(
          '   durum',
          await p
            .evaluate(
              `JSON.stringify(window.game&&game.self?{name:game.self.id,mode:game.self.mode,hint:game.self.hint,ref:game.self.ref,energy:game.self.energy,nectar:game.self.nectar,act:game.self.act,pos:[game.self.x,game.self.y,game.self.z].map(v=>+v.toFixed(1)),btn:game.input.btn,on:game.input.enabled,toast:[...document.querySelectorAll('.toast')].map(e=>e.textContent),status:session.status}:{status:window.session&&session.status})`,
            )
            .catch(() => '?'),
        );
  }
  last = Date.now();
};
const site = S.api.replace('/api', '');
const from = (i: number) =>
  NET.length ? site.replace('127.0.0.1', NET[i % NET.length]!.ip) : process.env.DIST ? site : S.url;
let opened = 0;
const open = async (query: string): Promise<[Page, BrowserContext]> => {
  const c = await b.newContext({
    viewport: { width: 960, height: 540 },
    locale: 'tr-TR',
    bypassCSP: !!process.env.DIST || NET.length > 0,
  });
  const p = await c.newPage();
  errs.push(collectErrors(p));
  const at = from(opened++);
  await p.goto(`${at}/?q=low${query}`);
  if (NET.length) console.log('   giriş', at);
  return [p, c];
};
const ev = <T>(p: Page, js: string) => p.evaluate(js) as Promise<T>;
const until = (p: Page, js: string, ms = 9000) => p.waitForFunction(js, undefined, { timeout: ms, polling: 60 });
const dev = (p: Page, o: unknown) => ev(p, `game.net.send(${JSON.stringify({ t: 'dev', ...(o as object) })})`);
const hold = async (p: Page, key: string, js: string, ms = 12000) => {
  await p.keyboard.down(key);
  try {
    await until(p, js, ms);
  } finally {
    await p.keyboard.up(key);
  }
};
/** One well-timed press: holds E and lets go when the ring says so. */
const press = async (p: Page) => {
  await p.keyboard.down('KeyE');
  try {
    await until(p, `document.querySelector('.prompt.now')`, 9000);
  } finally {
    await p.keyboard.up('KeyE');
  }
};

let A!: Page;
let B!: Page;
await step('menü açılır, isimsiz başlanamaz', async () => {
  [A] = await open('');
  await A.waitForSelector('#menu .btn.go');
  await until(A, 'window.ready===true', 25000);
  await A.click('.btn.go');
  await until(A, `document.querySelector('.m-note').textContent.includes('ad ver')`);
  await A.fill('#name', 'Ada');
  await until(A, `document.querySelector('.m-foot .now').textContent.includes('arı')`);
});
await step('doğum: kapağı kemirip hücreden çıkar', async () => {
  await A.click('.btn.go');
  await until(A, `game.joined&&game.self&&game.self.mode===${Mode.cell}`, 15000);
  await until(A, `!document.getElementById('veil').classList.contains('on')`);
  await hold(A, 'KeyE', `game.self.mode===${Mode.walk}`);
  await until(A, 'game.guide.duty.step===1');
});
await step('davet bağlantısı: arkadaş komşu hücrede doğar', async () => {
  const inv = await ev<string>(A, 'session.inv');
  assert.match(inv, /^\w{4,}$/);
  [B] = await open(`&with=${inv}`);
  await until(B, 'window.ready===true', 25000);
  await B.fill('#name', 'Bora');
  await B.click('.btn.go');
  await until(B, 'game.joined&&game.self', 15000);
  await until(B, `[...document.querySelectorAll('.toast')].some(e=>e.textContent.includes('Ada'))`);
  await until(B, '(game.guide.marks.get("friend")?.y??-9999)>-999');
  const d = await ev<number>(
    B,
    '(()=>{const m=game.guide.marks.get("friend"),s=game.self;return m?Math.hypot(m.x-s.x,m.y-s.y,m.z-s.z):99})()',
  );
  assert.ok(d < 14, `uzaklık ${d}`);
  await hold(B, 'KeyE', `game.self.mode===${Mode.walk}`);
});
await step('yürüyüş: W tuşu arıyı yürütür, Sekme koloni panelini açar', async () => {
  const p0 = await ev<number[]>(A, '[game.self.x,game.self.y,game.self.z]');
  await A.keyboard.down('KeyW');
  await until(A, `Math.hypot(game.self.x-(${p0[0]}),game.self.y-(${p0[1]}),game.self.z-(${p0[2]}))>1.5`, 4000).finally(
    () => A.keyboard.up('KeyW'),
  );
  await A.keyboard.press('Tab');
  await A.waitForSelector('.panel');
  await A.keyboard.press('Tab');
  await until(A, `!document.querySelector('.panel')`);
});
await step('uçuş ve çiçek: konar, nektar içer', async () => {
  await dev(A, { set: { heat: 36, energy: 80, nectar: 0 } });
  await until(A, 'game.net.flowers');
  const at = await ev<number[] | null>(
    A,
    '(()=>{const F=game.net.flowers,W=game.world;const f=W.flowers.find(f=>W.open[f.sp]&&(F[f.id]&15)>=11&&f.y<60);if(!f)return null;game.input.yaw=0;game.input.pitch=-.5;game.net.send({t:"dev",tp:[f.x,f.y+4,f.z+5]});return [f.id,f.sp]})()',
  );
  assert.ok(at, 'açık çiçek yok');
  await A.waitForTimeout(250);
  await hold(A, 'KeyE', 'game.self.nectar>0.02', 9000);
});
await step('besleme: Ada, Bora’yı ağızdan besler', async () => {
  await dev(A, { cell: 17130, set: { nectar: 0.8 } });
  await dev(B, { cell: 17132, set: { energy: 30, nectar: 0 } });
  await until(A, `game.net.remotes.has(${await ev<number>(B, 'game.self.id')})`);
  await ev(A, 'game.input.yaw=Math.PI;game.input.pitch=0');
  await hold(A, 'KeyW', `game.self.hint===${Hint.give}`, 4000);
  await press(A);
  await until(A, 'game.self.nectar<0.7', 3000);
  await until(
    B,
    `game.self.energy>31&&[...document.querySelectorAll('.toast')].some(e=>e.textContent.includes('Ada'))`,
  );
});
await step('dans: Bora gerçek yönü öğrenir (≤10°)', async () => {
  await dev(A, { cell: 17130, set: { site: { x: 620, z: 240, sp: 2, q: 9 } } });
  await dev(B, { cell: 17132 });
  await A.waitForTimeout(350);
  await A.keyboard.press('KeyG', { delay: 90 });
  await until(A, `game.self.mode===${Mode.dance}`);
  await until(B, 'game.guide.marks.has("dance")', 12000);
  const err = await ev<number>(
    B,
    '(()=>{const m=game.guide.marks.get("dance");let d=Math.atan2(m.x,-(m.z+700))-Math.atan2(620,-(240+700));d=Math.atan2(Math.sin(d),Math.cos(d));return Math.abs(d)*57.3})()',
  );
  assert.ok(err <= 10, `hata ${err}°`);
  await A.keyboard.press('KeyG', { delay: 90 });
  await until(A, `game.self.mode===${Mode.walk}`);
});
await step('eşek arısı: iğne isabet eder', async () => {
  await dev(A, { tp: [260, 40, -420], set: { heat: 36, energy: 90, hp: 100 } });
  await A.waitForTimeout(200);
  await ev(A, 'game.input.yaw=0;game.input.pitch=0;window.__hit=0;game.net.listen("hit",()=>window.__hit++)');
  await dev(A, { hornet: [0, 0, -2.2], still: 1 });
  await until(A, '[...game.net.remotes.values()].some(o=>o.net.kind===1)');
  await A.waitForTimeout(300);
  for (let i = 0; i < 6 && !(await ev<number>(A, 'window.__hit')); i++) {
    await ev(A, 'game.input.touchBtn|=16');
    await A.waitForTimeout(110);
    await ev(A, 'game.input.touchBtn&=~16');
    await A.waitForTimeout(700);
  }
  assert.ok(await ev<number>(A, 'window.__hit'), 'isabet yok');
});
await step('feromon çarkı: T ile açılır, ileti öteki oyuncuya ulaşır', async () => {
  await dev(B, { tp: [275, 45, -400] });
  await A.waitForTimeout(300);
  await A.keyboard.down('KeyT');
  await A.waitForSelector('.wheel');
  await A.keyboard.up('KeyT');
  await until(A, `!document.querySelector('.wheel')`);
  await A.keyboard.press('Digit2');
  await until(B, `[...document.querySelectorAll('.toast')].some(e=>e.textContent.includes('besin var'))`);
});
await step('kopma: kendiliğinden yeniden bağlanır, aynı ömür sürer', async () => {
  await dev(A, { cell: 17130, set: { age: 7.5, nectar: 0.33 } });
  await until(A, 'game.self.age>7.4&&game.self.nectar>0.3');
  await A.waitForTimeout(300);
  await ev(A, 'game.net.ws.close()');
  await until(A, `session.status==='offline'`);
  await until(A, `session.status==='online'&&game.self&&game.self.age>7.4&&game.pred.ready`, 9000);
  assert.ok((await ev<number>(A, 'game.self.nectar')) > 0.3);
});
await step('mola: Esc, ayarlar, çıkış ve kaldığı yerden devam', async () => {
  await A.waitForTimeout(500);
  await A.keyboard.press('KeyP');
  await A.waitForSelector('dialog[open]');
  await A.click('dialog .btn:has-text("Ayarlar")');
  await until(A, `document.querySelector('dialog h2').textContent==='Ayarlar'`);
  await A.click('dialog .btn:has-text("Geri")');
  // http adresinde pano arayüzü yoktur; yedek yol denenir. Bilgisayarın gerçek panosuna dokunulmaz.
  await ev(
    A,
    `(()=>{Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true});document.execCommand=(c)=>{window.__copied=c==='copy'&&document.activeElement.value;return true}})()`,
  );
  await A.click('dialog .btn:has-text("Arkadaş çağır")');
  assert.ok((await ev<number>(A, `document.querySelectorAll('.qr path').length`)) >= 1, 'karekod yok');
  await A.click('dialog .btn.go:has-text("kopyala")');
  await until(
    A,
    `/with=${await ev<string>(A, 'session.inv')}$/.test(window.__copied)&&document.querySelector('dialog .btn.go').textContent.includes('kopyalandı')`,
  );
  await A.click('dialog .btn:has-text("Geri")');
  await A.click('dialog .btn:has-text("Hücrene çekil")');
  await until(A, `!document.querySelector('#menu').hidden&&document.querySelector('.btn.go').textContent==='Uyan'`);
  await until(A, `document.querySelector('.m-saved').textContent.includes('8. gün')`);
  await A.click('.btn.go');
  await until(A, 'game.joined&&game.self&&game.self.age>7.4', 9000);
});
await step('ölüm: Yaşam Kartı, kalıtım ve yeniden doğum', async () => {
  await A.waitForTimeout(700);
  await dev(A, { kill: 'hornet' });
  await A.waitForSelector('.finale .photo', { timeout: 9000 });
  await A.click('.trait:has-text("Kışlık kürk")');
  await A.waitForTimeout(900);
  await A.screenshot({ path: '.shots/e2e-card.png' });
  await A.click('.finale .btn.go');
  await until(A, `!document.querySelector('.finale')&&game.self.mode===${Mode.cell}`);
  assert.equal(await ev<number>(A, 'session.lives'), 1);
});
if (process.env.DIST)
  await step('derlenmiş sürüm: güvenlik başlığı oyunu engellemiyor, dosyalar sıkıştırılmış', async () => {
    const html = await (await fetch(site)).text();
    const js = /src="(\/assets\/main-[^"]+)"/.exec(html)![1]!;
    const r = await fetch(site + js, { headers: { 'accept-encoding': 'br' } });
    assert.equal(r.headers.get('content-encoding'), 'br');
    assert.match(html, /property="og:image" content="http:\/\/127/);
    assert.equal((await fetch(`${site}/..%2f..%2fpackage.json`)).status, 403);
    const p = await b.newPage({ viewport: { width: 640, height: 360 } });
    const e = collectErrors(p);
    await p.goto(`${site}/?q=low&auto=Csp`);
    for (
      let i = 0;
      i < 100 && !(await ev<boolean>(p, 'window.ready===true&&!!window.game&&game.joined&&game.pred.ready'));
      i++
    )
      await p.waitForTimeout(100);
    await p.waitForTimeout(1200);
    assert.ok(await ev<boolean>(p, '!!window.game&&game.joined'), 'oyuna girilemedi');
    assert.equal(e.length, 0, e.slice(0, 2).join(' | '));
    await p.close();
  });
await step('konsolda hata yok, öngörü sıçramıyor', async () => {
  const all = [...new Set(errs.flat())].filter((e) => !/WebSocket|pointer ?lock/i.test(e));
  assert.equal(all.length, 0, all.slice(0, 3).join('\n'));
});
await b.close();
await S.close();
console.log(failed ? `${failed} ADIM KALDI` : 'HEPSİ GEÇTİ', `${((Date.now() - T0) / 1000).toFixed(0)} sn`);
process.exit(failed ? 1 : 0);
